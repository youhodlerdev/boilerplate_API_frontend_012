import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import {
  assertWalletDataVersion,
  createPool,
  databaseReady,
  WALLET_DATA_VERSION,
  WalletDataVersionError,
} from "../backend/database.js";
import { migrate } from "../backend/migrate.js";
import { loadSigningKey } from "../backend/idp/keys.js";
import { readConfig } from "../backend/config.js";
import { createApp } from "../backend/app.js";
import { Auth } from "../backend/auth.js";
import { Edge } from "../backend/edge.js";
import type { IdentityAdapter } from "../backend/identity.js";

test(
  "migrates the previous ProjectSpodOne schema while preserving users, sessions and the signing key",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    const admin = createPool(url.toString());
    const schema = `wallet_version_${randomBytes(8).toString("hex")}`;
    url.searchParams.set("options", `-c search_path=${schema}`);
    const pool = createPool(url.toString());
    const wrappingSecret = randomBytes(32).toString("hex");
    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
      await migrate(pool);
      const key = await loadSigningKey(pool, wrappingSecret);
      await pool.query(`
        DROP TABLE wallet_data_version, wallet_verification_links, wallet_signup_steps, wallet_signups;
        ALTER TABLE sandbox_identity_users DROP COLUMN username, DROP COLUMN display_name;
        INSERT INTO sandbox_identity_users (subject, email, password_hash, credential_version)
        VALUES ('11111111-1111-4111-8111-111111111111', 'legacy@example.com',
                'disposable-fixture', '22222222-2222-4222-8222-222222222222');
        INSERT INTO session (sid, sess, expire)
        VALUES ('legacy-session', '{"csrf":"fixture"}', NOW() + interval '1 hour');
        INSERT INTO wallet_auth (sid, payload)
        VALUES ('legacy-session', '{"fixture":"preserved"}');
      `);
      await assert.rejects(assertWalletDataVersion(pool), WalletDataVersionError);
      await migrate(pool);
      await migrate(pool);
      await assertWalletDataVersion(pool);
      assert.deepEqual((await pool.query(
        "SELECT email, password_hash, display_name FROM sandbox_identity_users",
      )).rows, [{ email: "legacy@example.com", password_hash: "disposable-fixture", display_name: null }]);
      assert.deepEqual((await pool.query("SELECT sess, payload FROM session JOIN wallet_auth USING(sid)")).rows,
        [{ sess: { csrf: "fixture" }, payload: { fixture: "preserved" } }]);
      assert.equal((await loadSigningKey(pool, wrappingSecret)).publicJwk.kid, key.publicJwk.kid);

      await pool.query("UPDATE wallet_data_version SET version = $1", [WALLET_DATA_VERSION + 1]);
      await assert.rejects(assertWalletDataVersion(pool), WalletDataVersionError);
      await assert.rejects(migrate(pool), WalletDataVersionError);
    } finally {
      await pool.end();
      try {
        await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      } finally {
        await admin.end();
      }
    }
  },
);

test(
  "Postgres sessions: migrations, isolation, CSRF, refresh recovery, restart, logout",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const pool = createPool(process.env.TEST_DATABASE_URL!);
    const config = readConfig({
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      SESSION_SECRET: randomBytes(32).toString("hex"),
      B2B2X_ENABLED: "true",
      B2B2X_BASE_URL: "https://b2b2x-sandbox.youhodler.com/api",
      IDP_KEY_ENCRYPTION_SECRET: "i".repeat(32),
      OIDC_ISSUER_URL: "https://wallet.example/idp",
      B2B2X_FEDERATION_AUDIENCE:
        "enterprises/33333333-3333-4333-8333-333333333333",
      APP_ORIGIN: "https://wallet.example",
      NODE_ENV: "production",
    });
    const ids = {
      a: randomUUID(),
      b: randomUUID(),
    };
    const verificationUrl = "https://in.sumsub.com/websdk/p/sbx_test_fixture";
    const foreignClient = "44444444-4444-4444-8444-444444444444";
    let linkIssues = 0;
    let bVerified = true;
    let loseIssueResponse = false;
    const refreshCalls: Array<{
      refresh_token: string;
      next_refresh_token: string;
    }> = [];
    const revoked: string[] = [];
    let loseFirstRefresh = true;
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status });
    const edge = new Edge(config.baseUrl, async (input, init) => {
      const url = new URL(String(input)),
        body = init?.body ? JSON.parse(init.body as string) : undefined;
      const bearer =
        new Headers(init?.headers).get("authorization")?.slice(7) || "";
      const user = bearer.endsWith("b") ? "b" : "a",
        id = ids[user];
      if (url.pathname === "/api/oauth/token") {
        if (body.grant_type === "refresh_token") {
          refreshCalls.push(body);
          if (loseFirstRefresh) {
            loseFirstRefresh = false;
            return json({ error: "temporarily_unavailable" }, 503);
          }
          return json({
            access_token: "access-a",
            token_type: "Bearer",
            expires_in: 3600,
            refresh_token: body.next_refresh_token,
            session_expires_in: 7200,
          });
        }
        return json({
          access_token: `access-${body.subject_token}`,
          token_type: "Bearer",
          expires_in: 3600,
          refresh_token: `refresh-${body.subject_token}`,
          session_expires_in: 7200,
        });
      }
      if (url.pathname === "/api/oauth/revoke") {
        revoked.push(body.token);
        return json({});
      }
      if (url.pathname === "/api/me/capabilities" && bearer === "admin-token")
        return json({
          subject: "55555555-5555-4555-8555-555555555555",
          subject_kind: "user",
          context: config.audience,
          capabilities: ["clients.read", "kyc.verify"],
        });
      if (url.pathname === "/api/me/capabilities")
        return json({
          subject: id,
          subject_kind: "user",
          context: `clients/${id}`,
          capabilities: [],
        });
      if (url.pathname === "/api/me/profile")
        return json({
          principal: {
            id,
            kind: "user",
            display_name: user === "a" ? null : "Profile B",
            email: user === "a" ? null : "profile-b@example.com",
          },
          workspace: { ref: `clients/${id}`, display_name: user },
        });
      if (url.pathname.startsWith("/api/clients/")) {
        const target = url.pathname.split("/").at(-1);
        if (bearer !== "admin-token" && target !== id) return json({}, 403);
        return json({
          id: target,
          resource: "client",
          status: "active",
          scope_ref: target === foreignClient ? `enterprises/${foreignClient}` : config.audience,
          kyc_stage: target === ids.b && bVerified ? "verified" : null,
          kyb_stage: null,
          kyb_state: null,
        });
      }
      if (url.pathname === `/api/kyc/clients/${ids.a}/sessions`) {
        assert.equal(bearer, "admin-token");
        assert.deepEqual(body, { applicant_type: "company", country: "CH" });
        linkIssues++;
        if (loseIssueResponse) return json({}, 503);
        return json({ external_user_id: `clients/${ids.a}`, verification_link: verificationUrl });
      }
      if (url.pathname === "/api/client-accounts")
        return json({
          items: [
            {
              id,
              resource: "client_account",
              scope_ref: `clients/${id}`,
              status: "active",
            },
          ],
          next_page_token: null,
        });
      if (url.pathname.match(/^\/api\/client-accounts\/[^/]+$/)) {
        const target = url.pathname.split("/").at(-1)!;
        return json({
          id: target,
          resource: "client_account",
          scope_ref: `clients/${target}`,
          status: "active",
        });
      }
      if (url.pathname.endsWith("/balances"))
        return json({
          items: [
            {
              owner_ref: id,
              owner_subtype: "client_account",
              asset: "USD",
              available: "10.000000000000000001",
              held: "0",
              total: "10.000000000000000001",
              updated_at: "2026-11-16T10:00:00Z",
            },
          ],
        });
      throw new Error("Unexpected test upstream request");
    });
    const identity: IdentityAdapter = {
      password: async (email: string) => (email.startsWith("b") ? "b" : "a"),
      whoami: async (token) => ({
        active: true,
        expires_at: new Date(Date.now() + 12 * 3600_000).toISOString(),
        id: "kratos-session",
        identity: { traits: { email: `${token}@example.com`, name: `wallet-${token}` } },
      }),
      mint: async (token: string) => ({ subjectToken: token, subjectTokenType: "urn:ietf:params:oauth:token-type:id_token" as const, expiresAt: new Date(Date.now()+300_000).toISOString() }),
      logout: async () => {},
    };
    const auth = new Auth(pool, edge, identity, config);
    let instance = createApp(config, pool, { auth });
    const api = () => request(instance.app);
    const cookie = (response: request.Response) =>
      (response.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
    const sidFrom = async (principal: string) =>
      (
        await pool.query<{ sid: string }>(
          "SELECT sid FROM wallet_auth WHERE payload->>'subject'=$1",
          [principal],
        )
      ).rows[0].sid;
    try {
      await migrate(pool);
      await migrate(pool);
      assert.equal(await databaseReady(pool), true);
      assert.equal((await api().get("/health")).status, 200);
      const anon = await api()
        .get("/api/session")
        .set("X-Forwarded-Proto", "https");
      assert.equal(anon.body.state, "anonymous");
      assert.match(anon.headers["set-cookie"][0], /HttpOnly/);
      assert.match(anon.headers["set-cookie"][0], /Secure/);
      assert.match(anon.headers["set-cookie"][0], /SameSite=Lax/);
      const anonCookie = cookie(anon);
      assert.equal(
        (
          await api()
            .post("/api/auth/login")
            .set("Cookie", anonCookie)
            .send({ email: "a@example.com", password: "test" })
        ).status,
        403,
      );
      const login = await api()
        .post("/api/auth/login")
        .set("Cookie", anonCookie)
        .set("X-Forwarded-Proto", "https")
        .set("Origin", config.origin)
        .set("x-csrf-token", anon.body.csrfToken)
        .send({ email: "a@example.com", password: "test" });
      assert.equal(login.status, 200);
      assert.equal(login.body.state, "authenticated");
      const aCookie = cookie(login);
      assert.notEqual(aCookie, anonCookie);
      assert.equal(
        (await api().get("/api/accounts").set("Cookie", anonCookie)).status,
        401,
      );
      assert.equal(
        (await api().get("/api/verification").set("Cookie", anonCookie)).status,
        401,
      );
      const profileA = await api().get("/api/session").set("Cookie", aCookie);
      assert.deepEqual(profileA.body.principal, {
        id: ids.a, kind: "user", display_name: "wallet-a", email: "a@example.com",
      });
      const verificationA = await api().get(`/api/verification?client_id=${ids.b}`)
        .set("Cookie", aCookie);
      assert.equal(verificationA.status, 200);
      assert.equal(verificationA.headers["cache-control"], "private, no-store");
      assert.deepEqual(verificationA.body, { status: "not_verified", linkAvailable: false });
      const company = { applicant_type: "company", country: "CH" };
      const issue = (client_id: string, retry = false) => api().post("/api/admin/verification-links")
        .set("Authorization", "Bearer admin-token")
        .send({ client_id, ...company, ...(retry && { retry_pending: true }) });
      assert.equal((await api().post("/api/admin/verification-links").set("Cookie", aCookie)
        .send({ client_id: ids.a, ...company })).status, 401);
      assert.equal((await api().post("/api/admin/verification-links")
        .set("Authorization", "Bearer access-a").send({ client_id: ids.a, ...company })).status, 403);
      assert.equal((await issue(foreignClient)).status, 404);
      assert.equal((await issue(ids.b)).status, 409);
      assert.equal((await api().get("/api/verification/link").set("Cookie", aCookie)).status, 404);
      const concurrent = await Promise.all([issue(ids.a), issue(ids.a)]);
      const published = concurrent.find((result) => result.status === 201)!;
      assert.equal(concurrent.filter((result) => result.status === 201).length, 1);
      assert.equal(published.body.state, "published");
      assert.equal((await issue(ids.a)).body.state, "already_published");
      assert.equal(linkIssues, 1);
      assert.equal(published.text.includes(verificationUrl), false);
      const availability = await api().get("/api/verification").set("Cookie", aCookie);
      assert.deepEqual(availability.body, { status: "not_verified", linkAvailable: true });
      const redirect = await api().get("/api/verification/link").set("Cookie", aCookie);
      assert.equal(redirect.status, 303);
      assert.equal(redirect.headers.location, verificationUrl);
      assert.equal(redirect.headers["referrer-policy"], "no-referrer");
      assert.equal(redirect.headers["cache-control"], "no-store");
      const encrypted = await pool.query("SELECT encrypted_link FROM wallet_verification_links WHERE client_ref = $1",
        [`clients/${ids.a}`]);
      assert.equal(encrypted.rows[0].encrypted_link.includes(verificationUrl), false);
      const accounts = await api().get("/api/accounts").set("Cookie", aCookie);
      assert.equal(accounts.status, 200);
      assert.equal(accounts.body.items[0].id, ids.a);
      assert.equal(
        (
          await api()
            .get(`/api/accounts/${ids.b}/balances`)
            .set("Cookie", aCookie)
        ).status,
        403,
      );
      assert.equal(
        (
          await api()
            .get(`/api/accounts/${ids.a}/balances`)
            .set("Cookie", aCookie)
        ).body.items[0].available,
        "10.000000000000000001",
      );
      const anonB = await api()
        .get("/api/session")
        .set("X-Forwarded-Proto", "https");
      const loginB = await api()
        .post("/api/auth/login")
        .set("Cookie", cookie(anonB))
        .set("X-Forwarded-Proto", "https")
        .set("Origin", config.origin)
        .set("x-csrf-token", anonB.body.csrfToken)
        .send({ email: "b@example.com", password: "test" });
      const bCookie = cookie(loginB);
      const profileB = await api().get("/api/session").set("Cookie", bCookie);
      assert.deepEqual(profileB.body.principal, {
        id: ids.b, kind: "user", display_name: "Profile B", email: "profile-b@example.com",
      });
      const verificationB = await api().get("/api/verification").set("Cookie", bCookie);
      assert.equal(verificationB.status, 200);
      assert.deepEqual(verificationB.body, { status: "verified", linkAvailable: false });
      bVerified = false;
      const otherAvailability = await api().get(`/api/verification?client_id=${ids.a}`).set("Cookie", bCookie);
      assert.deepEqual(otherAvailability.body, { status: "not_verified", linkAvailable: false });
      assert.equal((await api().get(`/api/verification/link?client_id=${ids.a}`)
        .set("Cookie", bCookie)).status, 404);
      assert.equal((await api().get("/api/verification/link")).status, 401);
      await pool.query("UPDATE wallet_verification_links SET expires_at=NOW() WHERE client_ref = $1",
        [`clients/${ids.a}`]);
      assert.equal((await api().get("/api/verification/link").set("Cookie", aCookie)).status, 404);
      loseIssueResponse = true;
      assert.equal((await issue(ids.a)).status, 502);
      assert.equal((await issue(ids.a)).body.error.code, "verification_issue_pending");
      assert.equal((await issue(ids.a, true)).status, 409);
      assert.equal(linkIssues, 2);
      await pool.query("UPDATE wallet_verification_links SET attempted_at=NOW() - interval '2 minutes' WHERE client_ref = $1",
        [`clients/${ids.a}`]);
      loseIssueResponse = false;
      assert.equal((await issue(ids.a, true)).status, 201);
      assert.equal(linkIssues, 3);
      assert.equal(
        (
          await api()
            .get(`/api/accounts/${ids.a}/balances`)
            .set("Cookie", bCookie)
        ).status,
        403,
      );
      assert.equal(
        (await api().get("/api/accounts").set("Cookie", bCookie)).body.items[0]
          .id,
        ids.b,
      );
      const sid = await sidFrom(ids.a);
      await pool.query(
        `UPDATE wallet_auth SET payload=jsonb_set(payload,'{accessExpires}','0') WHERE sid=$1`,
        [sid],
      );
      await assert.rejects(auth.current(sid), { code: "upstream_unavailable" });
      const pending = (
        await pool.query("SELECT payload FROM wallet_auth WHERE sid=$1", [sid])
      ).rows[0].payload.pendingNext;
      assert.match(pending, /^yhrt_[A-Za-z0-9_-]{43}$/);
      const resumed = await Promise.all([
        auth.current(sid),
        auth.current(sid),
        auth.current(sid),
      ]);
      assert.equal(refreshCalls.length, 2);
      assert.equal(
        refreshCalls[0].next_refresh_token,
        refreshCalls[1].next_refresh_token,
      );
      assert.equal(
        refreshCalls[0].refresh_token,
        refreshCalls[1].refresh_token,
      );
      assert.ok(resumed.every((x) => x.refreshToken === pending));
      // Rebuild the Express application against the same database: no memory sessions.
      instance.close();
      instance = createApp(config, pool, {
        auth: new Auth(pool, edge, identity, config),
      });
      assert.equal(
        (await api().get("/api/accounts").set("Cookie", aCookie)).status,
        200,
      );
      const out = await api()
        .post("/api/auth/logout")
        .set("Cookie", aCookie)
        .set("Origin", config.origin)
        .set("x-csrf-token", login.body.csrfToken)
        .send({});
      assert.equal(out.status, 200);
      assert.equal(out.body.upstreamRevoked, true);
      assert.ok(revoked.includes(pending));
      assert.equal(
        (await api().get("/api/accounts").set("Cookie", aCookie)).status,
        401,
      );
      assert.equal(
        (await api().get("/api/accounts").set("Cookie", bCookie)).status,
        200,
      );
      await pool.query(
        `UPDATE wallet_auth SET payload=jsonb_set(payload,'{absoluteExpires}','0') WHERE sid=$1`,
        [await sidFrom(ids.b)],
      );
      assert.equal(
        (await api().get("/api/accounts").set("Cookie", bCookie)).status,
        401,
      );
    } finally {
      instance.close();
      await pool.end();
    }
  },
);
