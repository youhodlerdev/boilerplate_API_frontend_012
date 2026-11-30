import { TOTP } from "otpauth";
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { importJWK, jwtVerify } from "jose";
import { createPool } from "../backend/database.js";
import { migrate } from "../backend/migrate.js";
import { loadSigningKey } from "../backend/idp/keys.js";
import { provisionSandboxUsers, SandboxPasswordIdentity } from "../backend/idp/sandbox-password.js";
import { readConfig } from "../backend/config.js";
import { createApp } from "../backend/app.js";
import { Auth } from "../backend/auth.js";
import { Edge } from "../backend/edge.js";

test("embedded identity: persistence, real password login, isolation, expiry, reset and logout", { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const pool = createPool(process.env.TEST_DATABASE_URL!);
  const secret = "disposable-test-database-wrapping-key-only";
  const config = readConfig({ DATABASE_URL: process.env.TEST_DATABASE_URL,
    SESSION_SECRET: secret, IDP_KEY_ENCRYPTION_SECRET: secret, B2B2X_ENABLED: "true",
    APP_ORIGIN: "https://wallet.example", NODE_ENV: "production",
    B2B2X_FEDERATION_AUDIENCE: `enterprises/${randomUUID()}` });
  const users = [0, 1].map(() => ({ subject: randomUUID(), email: `${randomUUID()}@example.com`, password: randomBytes(20).toString("hex") }));
  let close = () => {};
  try {
    await migrate(pool); await migrate(pool);
    await provisionSandboxUsers(pool, users);
    // A username from before email-only sign-in stays a display name and no longer signs in.
    const username = `u${randomUUID().replaceAll('-', '').slice(0,20)}`;
    await pool.query("UPDATE sandbox_identity_users SET username=$2, display_name=NULL WHERE subject=$1", [users[0].subject, username]);
    await migrate(pool);
    const [key, concurrentKey] = await Promise.all([loadSigningKey(pool, secret), loadSigningKey(pool, secret)]);
    assert.equal(key.publicJwk.kid, concurrentKey.publicJwk.kid);
    await assert.rejects(loadSigningKey(pool, "wrong".repeat(8)));
    const publicKey = await importJWK(key.publicJwk, "RS256");
    let identity = new SandboxPasswordIdentity(pool, config.issuer!, config.identityClientId, key, secret);
    await assert.rejects(identity.password(users[0].email, "wrong"), { status: 401 });
    await assert.rejects(identity.password("unknown@example.com", "wrong"), { status: 401 });
    const token = await identity.password(users[0].email.toUpperCase(), users[0].password);
    await assert.rejects(identity.password(username, users[0].password), { status: 401 });
    assert.equal((await identity.whoami(token)).identity.traits.name, username);
    assert.equal((await identity.whoami(token)).identity.traits.email, users[0].email);
    const persisted = await pool.query("SELECT * FROM sandbox_identity_sessions WHERE subject=$1", [users[0].subject]);
    assert.ok(!JSON.stringify(persisted.rows).includes(token));
    const storedUser = (await pool.query("SELECT * FROM sandbox_identity_users WHERE subject=$1", [users[0].subject])).rows[0];
    assert.ok(!JSON.stringify(storedUser).includes(users[0].password));
    const encryptedKey = (await pool.query("SELECT encrypted FROM identity_signing_keys")).rows[0];
    assert.ok(!JSON.stringify(encryptedKey).includes("PRIVATE KEY"));
    identity = new SandboxPasswordIdentity(pool, config.issuer!, config.identityClientId, await loadSigningKey(pool, secret), secret);
    const minted = await identity.mint(token);
    const verified = await jwtVerify(minted.subjectToken, publicKey, { issuer: config.issuer, audience: config.identityClientId });
    assert.equal(verified.payload.sub, users[0].subject);
    assert.deepEqual(verified.payload.amr, ["pwd"]);
    await identity.logout(token);
    await assert.rejects(identity.whoami(token), { status: 401 });
    const revoked: string[] = [];
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
    // Real in-process identity and database; Edge is deliberately a contract double.
    const edge = new Edge(config.baseUrl, async (input, init) => {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(init.body as string) : {};
      if (url.pathname === "/api/oauth/token") {
        const { payload } = await jwtVerify(body.subject_token, publicKey, { issuer: config.issuer, audience: config.identityClientId });
        return json({ access_token: payload.sub, token_type: "Bearer", expires_in: 3600 });
      }
      if (url.pathname === "/api/oauth/revoke") { revoked.push(body.token); return json({}); }
      const subject = new Headers(init?.headers).get("authorization")?.slice(7);
      if (!users.some(x => x.subject === subject)) return json({}, 401);
      if (url.pathname.endsWith("/me/capabilities")) return json({ subject, subject_kind: "user", context: `clients/${subject}`, capabilities: [] });
      if (url.pathname.endsWith("/client-accounts")) return json({ items: [{ id: subject, resource: "client_account", scope_ref: `clients/${subject}`, status: "active" }], next_page_token: null });
      if (/\/client-accounts\/[^/]+$/.test(url.pathname)) {
        const target = url.pathname.split("/").at(-1);
        return json({ id: target, resource: "client_account", scope_ref: `clients/${target}`, status: "active" });
      }
      throw new Error("Unexpected test Edge route");
    });
    let auth = new Auth(pool, edge, identity, config);
    let instance = createApp(config, pool, { auth, sandboxIdentity: identity }); close = instance.close;
    const api = () => request(instance.app);
    const cookie = (response: request.Response) => response.headers["set-cookie"][0].split(";")[0];
    const login = async (user: typeof users[number]) => {
      const anon = await api().get("/api/session").set("X-Forwarded-Proto", "https");
      assert.equal(anon.body.state, "anonymous");
      const result = await api().post("/api/auth/login").set("Cookie", cookie(anon))
        .set("X-Forwarded-Proto", "https").set("Origin", config.origin).set("x-csrf-token", anon.body.csrfToken)
        .send({ email: user.email, password: user.password });
      assert.equal(result.status, 200); assert.equal(result.body.state, "authenticated");
      assert.match(result.headers["set-cookie"][0], /Secure/);
      assert.notEqual(cookie(result), cookie(anon));
      return result;
    };
    const a = await login(users[0]), b = await login(users[1]);
    const parallelReads = await Promise.all(Array.from({ length: 12 }, () => api().get("/api/accounts").set("Cookie", cookie(a))));
    assert.ok(parallelReads.every(x => x.status === 200));
    for (const [i, session] of [a, b].entries()) {
      const accounts = await api().get("/api/accounts").set("Cookie", cookie(session));
      assert.equal(accounts.body.items[0].id, users[i].subject);
      assert.equal((await api().get(`/api/accounts/${users[1-i].subject}/balances`).set("Cookie", cookie(session))).status, 403);
    }
    close();
    identity = new SandboxPasswordIdentity(pool, config.issuer!, config.identityClientId, await loadSigningKey(pool, secret), secret);
    auth = new Auth(pool, edge, identity, config);
    instance = createApp(config, pool, { auth, sandboxIdentity: identity }); close = instance.close;
    assert.equal((await api().get("/api/accounts").set("Cookie", cookie(a))).status, 200);
    await pool.query("UPDATE wallet_auth SET payload=jsonb_set(payload,'{accessExpires}','0') WHERE payload->>'subject'=$1", [users[0].subject]);
    assert.equal((await api().get("/api/accounts").set("Cookie", cookie(a))).status, 200);
    assert.equal((await api().post("/api/auth/logout").set("Cookie", cookie(a))).status, 403);
    const logout = await api().post("/api/auth/logout").set("Cookie", cookie(a)).set("Origin", config.origin).set("x-csrf-token", a.body.csrfToken);
    assert.equal(logout.status, 200);
    assert.equal((await api().get("/api/accounts").set("Cookie", cookie(a))).status, 401);
    await provisionSandboxUsers(pool, [{ ...users[1], password: "new-test-password" }]);
    assert.equal((await api().get("/api/accounts").set("Cookie", cookie(b))).status, 401);
    await assert.rejects(identity.password(users[1].email, users[1].password), { status: 401 });
    const fresh = await identity.password(users[1].email, "new-test-password");
    await pool.query("UPDATE sandbox_identity_sessions SET expires=NOW()-interval '1 second' WHERE subject=$1", [users[1].subject]);
    await assert.rejects(identity.mint(fresh), { status: 401 });
    await provisionSandboxUsers(pool, [{ ...users[1], active: false }]);
    await assert.rejects(identity.password(users[1].email, users[1].password), { status: 401 });
    await pool.query("DELETE FROM login_limits");
    const factorSession = await identity.password(users[0].email, users[0].password);
    await assert.rejects(identity.prepareTotp(factorSession, "wrong"), { status: 401 });
    const setup = await identity.prepareTotp(factorSession, users[0].password);
    assert.match(setup.qr, /^data:image\/png;base64,/);
    const otp = new TOTP({ secret: setup.secret, digits: 6, period: 30 });
    // Expired setup cannot activate a factor.
    await pool.query("UPDATE sandbox_identity_users SET totp_pending_expires=NOW()-interval '1 second' WHERE subject=$1", [users[0].subject]);
    await assert.rejects(identity.enableTotp(factorSession, otp.generate()), { code: "mfa_setup_expired" });
    const renewed = await identity.prepareTotp(factorSession, users[0].password);
    const factor = new TOTP({ secret: renewed.secret, digits: 6, period: 30 });
    const timestamp = Date.now();
    await identity.enableTotp(factorSession, factor.generate({ timestamp }));
    await assert.rejects(identity.mint(factorSession), { status: 401 });
    const challenged = await identity.password(users[0].email, users[0].password);
    await assert.rejects(identity.mint(challenged), { code: "mfa_required" });
    await assert.rejects(identity.completeMfa(challenged, factor.generate({ timestamp })), { code: "invalid_mfa_code" });
    // Adjacent time window is accepted once; concurrent replay loses the row-lock race.
    const code = factor.generate({ timestamp: timestamp + 30000 });
    const outcomes = await Promise.allSettled([identity.completeMfa(challenged, code), identity.completeMfa(challenged, code)]);
    assert.equal(outcomes.filter(x => x.status === "fulfilled").length, 1);
    const completed = outcomes.find(x => x.status === "fulfilled") as PromiseFulfilledResult<string>;
    const mfaToken = await identity.mint(completed.value);
    const mfaClaims = (await jwtVerify(mfaToken.subjectToken, publicKey)).payload;
    assert.deepEqual(mfaClaims.amr, ["pwd", "otp", "mfa"]);
    assert.equal(mfaClaims.acr, "urn:b2b2x-client:acr:mfa");
    await assert.rejects(identity.disableTotp(completed.value, users[0].password, code), { code: "invalid_mfa_code" });
    // Password provisioning must preserve an enrolled factor and revoke existing sessions.
    await provisionSandboxUsers(pool, [users[0]]);
    await assert.rejects(identity.mint(completed.value), { status: 401 });
    const afterReset = await identity.password(users[0].email, users[0].password);
    await assert.rejects(identity.whoami(afterReset), { code: "mfa_required" });
    await pool.query("DELETE FROM login_limits");
    for (let n = 0; n < 15; n++) await assert.rejects(identity.password(users[0].email, "wrong"), { status: 401 });
    await assert.rejects(identity.password(users[0].email, users[0].password), { status: 429 });
  } finally {
    close();
    await pool.query("DELETE FROM sandbox_identity_users WHERE subject=ANY($1::uuid[])", [users.map(x => x.subject)]);
    await pool.end();
  }
});
