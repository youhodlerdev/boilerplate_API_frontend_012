import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../../backend/app.js";
import { readConfig } from "../../backend/config.js";

describe("disabled integration and SPA boundary", () => {
  let directory: string;
  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "b2b2x-static-"));
    await writeFile(
      path.join(directory, "index.html"),
      "<!doctype html><title>Wallet</title>",
    );
  });
  afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
  });
  const app = () =>
    createApp(readConfig({ B2B2X_ENABLED: "false" }), undefined, {
      clientDirectory: directory,
    }).app;
  it("reports database unready without inventing health", async () => {
    const res = await request(app()).get("/health");
    expect(res.status).toBe(503);
    expect(res.body.status).toBe("unavailable");
  });
  it.each([
    "/api/accounts",
    "/api/session",
    "/api/verification",
    "/api/verification/link",
    "/api/accounts/id/balances",
    "/api/accounts/id/history",
  ])("blocks %s as JSON, without sessions or credentials", async (url) => {
    const res = await request(app()).get(url);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("integration_not_configured");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
  it("blocks login and exposes only non-secret status", async () => {
    expect((await request(app()).post("/api/auth/login").send({})).status).toBe(
      503,
    );
    expect((await request(app()).post("/api/auth/signup").send({})).status).toBe(503);
    expect((await request(app()).post("/api/admin/verification-links").send({})).status).toBe(503);
    const status = await request(app()).get("/api/status");
    expect(status.body).toMatchObject({
      integration: "not_configured",
      sessions: false,
      signup: false,
      contract: "0.1.0",
      walletDataVersion: 2,
    });
    expect(status.headers["cache-control"]).toBe("no-store");
  });
  it.each([
    "/api/unknown",
    "/auth/callback",
    "/assets/missing.js",
    "/missing.svg",
  ])("does not return HTML success for %s", async (url) => {
    const res = await request(app()).get(url).set("accept", "text/html");
    expect(res.status).toBe(404);
    expect(res.type).toBe("application/json");
  });
  it.each(["/history", "/profile", "/profile/verification", "/profile/security", "/profile/connection"])(
    "serves the SPA for %s", async (url) => {
      const res = await request(app()).get(url).set("accept", "text/html");
      expect(res.status).toBe(200);
      expect(res.text).toContain("<title>Wallet</title>");
    },
  );
});
describe("runtime configuration", () => {
  it("parses flags strictly", () => {
    expect(readConfig({ B2B2X_ENABLED: "false" }).enabled).toBe(false);
    expect(() => readConfig({ B2B2X_ENABLED: "yes" })).toThrow();
  });
  it("fails closed with incomplete live identity inputs", () => {
    expect(() => readConfig({ B2B2X_ENABLED: "true" })).toThrow(
      /Live mode requires/,
    );
  });
  it("keeps disabled build independent of identity settings", () => {
    expect(readConfig({ B2B2X_ENABLED: "false" }).issuer).toBeUndefined();
  });
  it("uses the Render origin and enforces HTTPS in production", () => {
    expect(
      readConfig({
        NODE_ENV: "production",
        RENDER_EXTERNAL_URL: "https://wallet.example",
      }).origin,
    ).toBe("https://wallet.example");
    expect(() =>
      readConfig({
        NODE_ENV: "production",
        APP_ORIGIN: "http://wallet.example",
      }),
    ).toThrow();
  });
});
