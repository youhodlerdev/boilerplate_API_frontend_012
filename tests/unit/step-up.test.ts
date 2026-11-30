import type pg from "pg";
import { expect, it, vi } from "vitest";
import { Auth, type AuthRecord } from "../../backend/auth";
import { readConfig } from "../../backend/config";
import { Edge } from "../../backend/edge";
import { ApiError } from "../../backend/errors";
import type { IdentityAdapter } from "../../backend/identity";

it.each(["success", "lost response"] as const)("preserves the session across promotion with %s", async (outcome) => {
  const subject = "11111111-1111-4111-8111-111111111111";
  const config = readConfig({ APP_ORIGIN: "https://wallet.example", DATABASE_URL: "postgres://unused",
    IDP_KEY_ENCRYPTION_SECRET: "x".repeat(32), B2B2X_FEDERATION_AUDIENCE: `enterprises/${subject}` });
  const original: AuthRecord = {
    subject, clientRef: `clients/${subject}`, accessToken: "original-access", refreshToken: "original-refresh",
    identityToken: "identity-session", identityMode: config.identityMode, identityIssuer: config.issuer!,
    accessExpires: Date.now() + 120_000, absoluteExpires: Date.now() + 300_000,
  };
  let stored = structuredClone(original);
  let promoted = false;
  const db = {
    release: vi.fn(),
    query: vi.fn(async (sql: string, args?: string[]) => {
      if (sql.includes("JOIN session")) return { rows: [{ payload: structuredClone(stored) }] };
      if (sql.startsWith("INSERT INTO wallet_auth")) stored = JSON.parse(args![1]);
      return { rows: [] };
    }),
  };
  const pool = { connect: async () => db } as unknown as pg.Pool;
  const identity: IdentityAdapter = {
    password: vi.fn(), logout: vi.fn(),
    stepUpTotp: vi.fn(async (_token, code) => {
      if (code !== "123456") throw new ApiError(400, "invalid_mfa_code", "Invalid code");
    }),
    whoami: async () => ({ active: true, id: "identity", expires_at: new Date(original.absoluteExpires).toISOString(),
      identity: { traits: { email: "test@example.test" } } }),
    mint: async () => ({ subjectToken: "fresh-assertion", subjectTokenType: "urn:ietf:params:oauth:token-type:id_token",
      expiresAt: new Date(original.absoluteExpires).toISOString() }),
  };
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/me/capabilities")) return Response.json({
      subject_kind: "user", subject, context: original.clientRef, capabilities: ["accounts.read"],
    });
    expect(path).toBe("/api/oauth/token");
    const request = JSON.parse(String(init?.body));
    expect(request).toMatchObject({ refresh_token: original.refreshToken, next_refresh_token: stored.pendingNext });
    expect(stored.pendingNext).toMatch(/^yhrt_[A-Za-z0-9_-]{43}$/);
    if (request.grant_type === "urn:ietf:params:oauth:grant-type:token-exchange") {
      expect(request).toMatchObject({ subject_token: "fresh-assertion", audience: config.audience });
      promoted = true;
      if (outcome === "lost response") throw new Error("Lost promotion response after rotation");
    } else {
      expect(request.grant_type).toBe("refresh_token");
      expect(promoted).toBe(true);
    }
    return Response.json({ access_token: "promoted-access", token_type: "Bearer", expires_in: 120,
      refresh_token: stored.pendingNext, session_expires_in: 300 });
  });
  const auth = new Auth(pool, new Edge("https://edge.example/api", fetch), identity, config);
  await expect(auth.stepUp("sid", "000000")).rejects.toMatchObject({ code: "invalid_mfa_code" });
  expect(stored.pendingNext).toBeUndefined();
  expect(promoted).toBe(false);
  if (outcome === "lost response") {
    await expect(auth.stepUp("sid", "123456")).rejects.toMatchObject({ code: "upstream_unavailable" });
    const successor = stored.pendingNext;
    expect(successor).toMatch(/^yhrt_[A-Za-z0-9_-]{43}$/);
    await expect(auth.current("sid")).resolves.toMatchObject({ accessToken: "promoted-access", refreshToken: successor });
  } else {
    await expect(auth.stepUp("sid", "123456")).resolves.toBeUndefined();
    expect(stored).toMatchObject({ accessToken: "promoted-access", refreshToken: expect.stringMatching(/^yhrt_/) });
  }
  expect(stored).toMatchObject({ identityToken: original.identityToken, absoluteExpires: original.absoluteExpires });
  expect(stored.pendingNext).toBeUndefined();
});
