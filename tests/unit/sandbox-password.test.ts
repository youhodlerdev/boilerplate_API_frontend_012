import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import express from "express";
import type pg from "pg";
import { generateKeyPair, exportJWK, jwtVerify } from "jose";
import { readConfig } from "../../backend/config.js";
import { hashPassword, verifyPassword, SandboxPasswordIdentity, sandboxIdentityRouter, sandboxUserInput } from "../../backend/idp/sandbox-password.js";
import { encryptFactor, newTotp } from "../../backend/idp/totp.js";

const env = { IDENTITY_MODE: "sandbox_password", APP_ORIGIN: "https://wallet.example",
  DATABASE_URL: "postgres://unused", IDP_KEY_ENCRYPTION_SECRET: "x".repeat(32) };
const subject = "11111111-1111-4111-8111-111111111111";
async function setup() {
  const pair = await generateKeyPair("RS256", { extractable: true });
  const jwk = await exportJWK(pair.publicKey);
  const row = { id: "session-id", subject, email: "test@example.com", authenticated_at: new Date(Date.now()-60_000), expires: new Date(Date.now()+3600_000) };
  const query = vi.fn(async () => ({ rows: [row] }));
  const pool = { query } as unknown as pg.Pool;
  const identity = new SandboxPasswordIdentity(pool, "https://wallet.example/idp", `enterprises/${subject}`, {
    privateKey: pair.privateKey, publicJwk: { kty: "RSA", n: jwk.n!, e: jwk.e!, kid: "test", alg: "RS256", use: "sig", key_ops: ["verify"] },
  }, "test-factor-encryption-secret-32bytes");
  return { identity, pair, row, query };
}
describe("embedded sandbox password identity", () => {
  it("starts without Kratos/tunnel and keeps integration disabled for registration", () => {
    expect(readConfig(env)).toMatchObject({ enabled: false, identityMode: "sandbox_password", issuer: "https://wallet.example/idp",  });
    expect(readConfig({ ...env, B2B2X_ENABLED: "true", SESSION_SECRET: "s".repeat(32), B2B2X_FEDERATION_AUDIENCE: `enterprises/${subject}` }).enabled).toBe(true);
    expect(readConfig({}).identityMode).toBe("sandbox_password");
  });
  it("allows the local Edge only for the localhost development wallet", () => {
    const local = { ...env, APP_ORIGIN: "http://localhost:5173", NODE_ENV: "development",
      B2B2X_BASE_URL: "http://localhost:3700/api" };
    expect(readConfig(local)).toMatchObject({ baseUrl: local.B2B2X_BASE_URL, issuer: "http://localhost:5173/idp" });
    expect(() => readConfig({ ...local, APP_ORIGIN: env.APP_ORIGIN })).toThrow();
    expect(() => readConfig({ ...local, APP_ORIGIN: env.APP_ORIGIN, NODE_ENV: "production" })).toThrow();
  });
  it.each([
    { B2B2X_BASE_URL: "https://production.example/api" },
    { B2B2X_BASE_URL: "https://b2b2x-sandbox.youhodler.com/api/" },
    { OIDC_ISSUER_URL: "https://other.example/idp" },
    { IDP_KEY_ENCRYPTION_SECRET: "short" }, { DATABASE_URL: "" },
    { KRATOS_PUBLIC_URL: "https://kratos.example" }, { IDENTITY_TUNNEL_URL: "https://tunnel.example" },
    { IDENTITY_TUNNEL_SECRET: "x".repeat(44) }, { RENDER_KRATOS_HOST: "kratos-private" },
    { RENDER_IDP_HOST: "idp-private" }, { PUBLISH_IDENTITY_DISCOVERY: "true" },
  ])("rejects conflicting or non-sandbox configuration %j", override => {
    expect(() => readConfig({ ...env, ...override })).toThrow();
  });
  it("salts password hashes and rejects wrong passwords", async () => {
    const a = await hashPassword("unit-test-password"), b = await hashPassword("unit-test-password");
    expect(a).not.toBe(b); expect(a).not.toContain("unit-test-password");
    expect(await verifyPassword("unit-test-password", a)).toBe(true);
    expect(await verifyPassword("wrong-password", a)).toBe(false);
    expect(await verifyPassword("anything", "invalid")).toBe(false);
    expect(sandboxUserInput.parse({ subject, email: "TEST@example.com", password: "unit-test-password" }).email).toBe("test@example.com");
  });
  it("signs enrollment-aware password evidence without claiming a second factor", async () => {
    const { identity, pair, query } = await setup();
    const result = await identity.mint(`sip_${"a".repeat(43)}`);
    const { payload } = await jwtVerify(result.subjectToken, pair.publicKey, { issuer: identity.issuer, audience: identity.audience, algorithms: ["RS256"] });
    expect(payload).toMatchObject({ sub: subject, amr: ["pwd"], acr: "urn:b2b2x-client:acr:mfa-if-enrolled", email_verified: false });
    expect(payload.exp! - payload.iat!).toBe(300);
    expect(Math.abs(Number(payload.auth_time) - Date.now()/1000)).toBeLessThan(3);
    expect(query.mock.calls[0]).not.toContain(`sip_${"a".repeat(43)}`);
  });
  it("rejects foreign, expired and revoked sessions", async () => {
    const { identity, query } = await setup();
    await expect(identity.whoami("legacy-kratos-token")).rejects.toMatchObject({ status: 401 });
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValue({ rows: [] });
    await expect(identity.mint(`sip_${"a".repeat(43)}`)).rejects.toMatchObject({ status: 401 });
  });
  it("requires an unused TOTP code and mints fresh assurance for the same identity session", async () => {
    const { identity, pair, row } = await setup();
    const authenticator = newTotp(row.email);
    const enrolled = {
      ...row, mfa_authenticated_at: new Date(Date.now() - 30 * 60_000),
      totp_secret: encryptFactor(authenticator.secret.base32, "test-factor-encryption-secret-32bytes", subject),
      totp_last_counter: "-1",
    };
    const query = vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes("INSERT INTO login_limits")) return { rows: [{ count: 1 }] };
      if (sql.includes("SET totp_last_counter")) enrolled.totp_last_counter = String(params?.[1]);
      if (sql.includes("SET mfa_authenticated_at=NOW()")) enrolled.mfa_authenticated_at = new Date();
      return { rows: [enrolled] };
    });
    const db = { query } as unknown as pg.PoolClient;
    const token = `sip_${"a".repeat(43)}`;
    const timestamp = Date.now();
    const code = authenticator.generate({ timestamp });
    await identity.stepUpTotp(token, code, db);
    await expect(identity.stepUpTotp(token, code, db)).rejects.toMatchObject({ code: "invalid_mfa_code" });
    const assertion = await identity.mint(token, db);
    const { payload } = await jwtVerify(assertion.subjectToken, pair.publicKey);
    expect(payload).toMatchObject({ sub: subject, sid: row.id, amr: ["pwd", "otp", "mfa"], acr: "urn:b2b2x-client:acr:mfa" });
    expect(Number(payload.auth_time)).toBeGreaterThanOrEqual(Math.floor(timestamp / 1000));
    expect(query.mock.calls.filter(([sql]) => sql.includes("SET mfa_authenticated_at=NOW()"))).toHaveLength(1);
  });
  it("exposes public keys only; no public password, mint, setup or admin endpoints", async () => {
    const { identity } = await setup();
    const app = express().use("/idp", sandboxIdentityRouter(identity));
    const jwks = await request(app).get("/idp/jwks");
    expect(jwks.status).toBe(200); expect(jwks.body.keys[0].d).toBeUndefined();
    const metadata = await request(app).get("/idp/.well-known/openid-configuration");
    expect(metadata.body.issuer).toBe(identity.issuer); expect(metadata.body.subject_token_endpoint).toBeUndefined();
    for (const path of ["/subject-token", "/users", "/setup", "/admin/identities", "/jwks?x=1", "/jwks/"])
      expect((await request(app).get(`/idp${path}`)).status).toBe(404);
    expect((await request(app).post("/idp/jwks")).status).toBe(404);
    expect((await request(app).head("/idp/jwks")).status).toBe(404);
  });
});
