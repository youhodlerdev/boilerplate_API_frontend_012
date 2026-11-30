import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import type pg from "pg";
import type { Auth } from "../../backend/auth.js";
import { walletRouter } from "../../backend/wallet.js";
import { units, command } from "../../backend/wallet-schemas.js";
import { ApiError } from "../../backend/errors.js";
const id = "11111111-1111-4111-8111-111111111111",
  target = "22222222-2222-4222-8222-222222222222",
  intent = "33333333-3333-4333-8333-333333333333";
function setup(
  options: {
    foreign?: boolean;
    expired?: boolean;
    attempted?: boolean;
    family?: string;
    result?: unknown;
    fail?: boolean;
    foreignInstruction?: boolean;
    localEdge?: boolean;
    agreementPending?: boolean;
  } = {},
) {
  const record = {
    subject: id,
    clientRef: `clients/${id}`,
    accessToken: "human-only",
  };
  const body =
    options.family === "conversions"
      ? {
          account_ref: `client-accounts/${id}`,
          from_amount: { value: "10", currency: "EUR" },
          to_currency: "USD",
        }
      : {
          source_ref: `client-accounts/${id}`,
          target_ref: `client-accounts/${target}`,
          amount: { value: "10", currency: "EUR" },
        };
  const row = {
    id: intent,
    subject: id,
    client_ref: record.clientRef,
    account_id: id,
    family: options.family || "internal-transfers",
    body,
    expires: new Date(Date.now() + (options.expired ? -10000 : 60000)),
    attempted: !!options.attempted,
    result: options.result || null,
  };
  const query = vi.fn(async (sql: string, _params?: unknown[]) => ({
    rows: sql.startsWith("SELECT *") ? [row] : [],
  }));
  const client = { query, release: vi.fn() },
    pool = { query, connect: async () => client } as unknown as pg.Pool;
  const http = vi.fn(
    async (
      path: string,
      _schema: unknown,
      opts: { headers?: Record<string, string>; body?: unknown },
    ) => {
      if (path.startsWith("/assets?"))
        return { items: [{ code: "EUR", kind: "fiat", active: true, display_name: "Euro" }], next_page_token: "following" };
      if (path.startsWith("/eligible-payout-methods?"))
        return {
          items: [
            { active: true, rail: "swift", display_name: "SWIFT", currencies: ["EUR", "GBP"] },
            { active: false, rail: "swift", display_name: "SWIFT", currencies: ["CHF"] },
          ],
          next_page_token: "another-page",
        };
      if (path.startsWith("/eligible-crypto-networks?") && path.includes("direction=withdrawal"))
        return {
          items: [{ active: true, assets: ["BTC", "USDC"] }, { active: false, assets: ["ETH"] }],
          next_page_token: null,
        };
      if (path.startsWith("/available-crypto-networks?") ||
          path.startsWith("/eligible-crypto-networks?"))
        return { items: [], next_page_token: null };
      if (path.startsWith("/prices/assets?"))
        return path.includes("quote_asset=USD")
          ? { quote_asset: "USD", prices: [{ asset: "CHF", price: "1.25", change_24h: "0.04" }] }
          : {
              quote_asset: "EUR",
              prices: [
                { asset: "BTC", price: "62500", change_24h: null },
                { asset: "ETH", price: "2600", change_24h: "90" },
                { asset: "USD", price: "0.9", change_24h: "0.01" },
              ],
            };
      const instruction = {
        id: intent,
        rail_class: "fiat",
        account_ref: `client-accounts/${options.foreignInstruction ? target : id}`,
        fiat_routing: { asset: "CHF", fiat_rail: "swift", reference: "RF-TEST" },
      };
      if (path.startsWith("/deposit-instructions?"))
        return { items: [instruction], next_page_token: null };
      if (path === "/deposit-instructions") return instruction;
      if (path === "/fee-previews")
        return {
          fee_preview: {
            fee_summary: { total: { value: "0", currency: "EUR" } },
            binding: "non_binding",
          },
        };
      if (path === "/action-tokens") return { token: "never-to-browser" };
      if (options.fail)
        throw new ApiError(502, "upstream_unavailable", "Timeout");
      return {
        id: target,
        status: "pending_compliance",
        account_ref: `client-accounts/${id}`,
        principal_amount: { value: "10", currency: "EUR" },
      };
    },
  );
  const own = vi.fn(async (_token: string, _record: unknown, a: string) => {
    if (options.foreign && a === target)
      throw new ApiError(403, "access_denied", "Denied");
    return { id: a, status: "active" };
  });
  const auth = {
    current: async () => record,
    edge: {
      authorizeAccount: own,
      balances: async () => ({
        items: [
          { asset: "EUR", available: "10.000000000000000001" },
          { asset: "USDC", available: "10" },
        ],
      }),
      http: { request: (path: string, schema: unknown, opts: Parameters<typeof http>[2]) =>
        path.startsWith("/legal/requirements?")
          ? Promise.resolve({ items: options.agreementPending ? [{ trigger: "onboarding", state: "pending", blocking: true }] : [] })
          : http(path, schema, opts) },
    },
  } as unknown as Auth;
  const app = express();
  app.use(express.json(), walletRouter(auth, pool, options.localEdge));
  app.use(
    (
      e: ApiError,
      _q: express.Request,
      r: express.Response,
      _n: express.NextFunction,
    ) => r.status(e.status || 400).json({ code: e.code }),
  );
  return { app, http, query, own, row };
}
describe("tracked fiat assets", () => {
  it("pages the local active fiat catalog with the customer's token", async () => {
    const { app, http } = setup({ localEdge: true });
    const response = await request(app).get("/catalog/fiat").query({ page_token: "next+/page" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: ["EUR"], next_page_token: "following" });
    expect(http).toHaveBeenCalledWith(
      "/assets?active=true&page_size=100&page_token=next%2B%2Fpage&kind=fiat",
      expect.anything(),
      expect.objectContaining({ token: "human-only" }),
    );
  });

  it("omits reference assets when using the hosted Edge", async () => {
    const { app, http } = setup();
    const response = await request(app).get("/catalog/fiat");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], next_page_token: null });
    expect(http).not.toHaveBeenCalled();
  });
});
describe("account crypto deposit discovery", () => {
  it("uses the owned account and forwards the availability cursor", async () => {
    const { app, http } = setup();
    const result = await request(app)
      .get(`/accounts/${id}/crypto-deposit-networks`)
      .query({ page_token: "a/b+?" });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ items: [], next_page_token: null });
    expect(http).toHaveBeenCalledWith(
      `/available-crypto-networks?direction=deposit&page_size=100&account_ref=client-accounts%2F${id}&page_token=a%2Fb%2B%3F`,
      expect.anything(),
      expect.objectContaining({ token: "human-only" }),
    );
  });
  it("uses the Client from the session for eligibility and denies foreign accounts", async () => {
    const { app, http } = setup({ foreign: true });
    const path = (account: string) => `/accounts/${account}/crypto-deposit-networks`;
    expect((await request(app).get(path(target)).query({ view: "eligible" })).status).toBe(403);
    expect(http).not.toHaveBeenCalled();
    const result = await request(app).get(path(id))
      .query({ view: "eligible", scope_ref: `clients/${target}` });
    expect(result.status).toBe(200);
    expect(http).toHaveBeenCalledWith(
      `/eligible-crypto-networks?direction=deposit&page_size=100&scope_ref=clients%2F${id}`,
      expect.anything(),
      expect.objectContaining({ token: "human-only" }),
    );
  });
});
describe("wallet financial boundary", () => {
  it("reads indicative prices with the authenticated account scope and validates the quote currency", async () => {
    const { app, http } = setup({ foreign: true });
    const path = (account: string) => `/accounts/${account}/prices`;
    const query = { assets: "BTC,BTC", quote_asset: "EUR", account_ref: `client-accounts/${target}` };
    await request(app).get(path(target)).query(query).expect(403);
    await request(app).get(path(id)).query({ ...query, quote_asset: "GBP" }).expect(400);
    expect(http).not.toHaveBeenCalled();
    const result = await request(app).get(path(id)).query(query).expect(200);
    expect(result.body).toEqual({
      quote_asset: "EUR",
      prices: [{ asset: "BTC", price: "62500", change_24h: null }],
      expires_at: expect.any(Number),
    });
    expect(http).toHaveBeenCalledWith(
      `/prices/assets?account_ref=client-accounts%2F${id}&assets=BTC&quote_asset=EUR`,
      expect.anything(),
      expect.objectContaining({ token: "human-only" }),
    );
  });
  it("uses the other display currency when the direct quote is missing", async () => {
    const { app, http } = setup();
    const get = (assets: string) => request(app).get(`/accounts/${id}/prices`)
      .query({ assets, quote_asset: "EUR" }).expect(200);
    const [result, sameSnapshot] = await Promise.all([get("BTC,CHF"), get("CHF,BTC")]);
    expect(sameSnapshot.body).toEqual(result.body);
    expect(result.body).toEqual({
      quote_asset: "EUR",
      prices: [
        { asset: "BTC", price: "62500", change_24h: null },
        { asset: "CHF", price: "1.125000000000000000", change_24h: null },
      ],
      expires_at: expect.any(Number),
    });
    expect(http.mock.calls.map(([path]) => path)).toEqual([
      `/prices/assets?account_ref=client-accounts%2F${id}&assets=BTC%2CCHF&quote_asset=EUR`,
      `/prices/assets?account_ref=client-accounts%2F${id}&assets=CHF&quote_asset=USD`,
      `/prices/assets?account_ref=client-accounts%2F${id}&assets=USD&quote_asset=EUR`,
    ]);
  });
  it("creates and lists pooled fiat deposit details for the authenticated account", async () => {
    const { app, http } = setup({ foreign: true });
    const path = (account: string) => `/accounts/${account}/fiat-deposit-instructions`;
    const routing = { asset: "CHF", fiat_rail: "swift" };
    await request(app).post(path(target)).set("Idempotency-Key", intent).send(routing).expect(403);
    expect(http).not.toHaveBeenCalled();
    await request(app).post(path(id)).set("Idempotency-Key", intent)
      .send({ ...routing, account_ref: `client-accounts/${target}` }).expect(400);
    const created = await request(app).post(path(id)).set("Idempotency-Key", intent).send(routing).expect(201);
    expect(created.body.fiat_routing.reference).toBe("RF-TEST");
    await request(app).get(path(id)).query({ page_token: "next" }).expect(200);
    expect(http.mock.calls.map(([upstream]) => upstream)).toEqual([
      "/deposit-instructions",
      `/deposit-instructions?account_ref=client-accounts%2F${id}&rail_class=fiat&page_token=next`,
    ]);
    expect(http.mock.calls[0][2]).toMatchObject({
      token: "human-only",
      headers: { "Idempotency-Key": expect.any(String) },
      body: { rail_class: "fiat", account_ref: `client-accounts/${id}`, routing },
    });
    const foreign = setup({ foreignInstruction: true });
    await request(foreign.app).get(path(id)).expect(409);
    await request(foreign.app).post(path(id)).set("Idempotency-Key", intent).send(routing).expect(409);
  });
  it("uses client-scoped withdrawal catalogs for crypto and fiat on owned accounts", async () => {
    const { app, http } = setup({ foreign: true });
    const path = (account: string) => `/accounts/${account}/withdrawal-assets`;
    await request(app).get(path(target)).query({ rail: "fiat" }).expect(403);
    expect(http).not.toHaveBeenCalled();
    const crypto = await request(app).get(path(id)).query({ rail: "crypto" }).expect(200);
    expect(crypto.body).toEqual({ items: ["BTC", "USDC"], next_page_token: null });
    const fiat = await request(app).get(path(id)).query({ rail: "fiat", page_token: "a/b+?" }).expect(200);
    expect(fiat.body).toEqual({ items: ["EUR", "GBP"], next_page_token: "another-page" });
    expect(http.mock.calls.map(([path]) => path)).toEqual([
      `/eligible-crypto-networks?scope_ref=clients%2F${id}&page_size=100&direction=withdrawal`,
      `/eligible-payout-methods?scope_ref=clients%2F${id}&page_size=100&page_token=a%2Fb%2B%3F`,
    ]);
  });
  it("keeps fiat payout rails and currency pairs scoped to the account owner", async () => {
    const { app, http } = setup({ foreign: true });
    const path = (account: string) => `/accounts/${account}/fiat-payout-methods`;
    await request(app).get(path(target)).expect(403);
    expect(http).not.toHaveBeenCalled();
    const result = await request(app).get(path(id))
      .query({ scope_ref: `clients/${target}`, page_token: "next" }).expect(200);
    expect(result.body).toEqual({
      items: [{ active: true, rail: "swift", display_name: "SWIFT", currencies: ["EUR", "GBP"] }],
      next_page_token: "another-page",
    });
    expect(http).toHaveBeenCalledWith(
      `/eligible-payout-methods?scope_ref=clients%2F${id}&page_size=100&page_token=next`,
      expect.anything(),
      expect.objectContaining({ token: "human-only" }),
    );
  });
  it("retains decimal precision and rejects zero/exponent inputs", () => {
    expect(units("10.000000000000000001") - units("10")).toBe(1n);
    expect(
      command.safeParse({
        kind: "transfer",
        target,
        amount: { value: "0", currency: "EUR" },
      }).success,
    ).toBe(false);
    expect(() => units("1e10")).toThrow();
  });
  it("checks destination account ownership before previewing a transfer", async () => {
    const s = setup({ foreign: true });
    expect(
      (
        await request(s.app)
          .post(`/accounts/${id}/preview`)
          .send({
            kind: "transfer",
            target,
            amount: { value: "1", currency: "EUR" },
          })
      ).status,
    ).toBe(403);
    expect(s.http).not.toHaveBeenCalled();
  });
  it("rejects amounts just above the exact available balance", async () => {
    const s = setup();
    expect(
      (
        await request(s.app)
          .post(`/accounts/${id}/preview`)
          .send({
            kind: "transfer",
            target,
            amount: { value: "10.000000000000000002", currency: "EUR" },
          })
      ).status,
    ).toBe(422);
    expect(s.http).not.toHaveBeenCalled();
  });
  it("persists the preview's immutable upstream command", async () => {
    const s = setup();
    const r = await request(s.app)
      .post(`/accounts/${id}/preview`)
      .send({
        kind: "transfer",
        target,
        amount: { value: "10", currency: "EUR" },
      });
    expect(r.status).toBe(200);
    expect(s.query.mock.calls[0][0]).toContain("INSERT INTO wallet_intents");
    expect(r.body.preview.binding).toBe(false);
  });
  it("refuses an expired unsubmitted preview", async () => {
    const s = setup({ expired: true });
    expect(
      (await request(s.app).post(`/intents/${intent}/confirm`).send({})).status,
    ).toBe(409);
    expect(s.http).not.toHaveBeenCalled();
  });
  it("refuses to send the command while a required agreement is pending", async () => {
    const s = setup({ agreementPending: true });
    await request(s.app).post(`/intents/${intent}/confirm`).send({}).expect(428);
    expect(s.http).not.toHaveBeenCalled();
  });
  it("reconciles attempted operations after expiry with the same upstream key", async () => {
    const s = setup({ expired: true, attempted: true, fail: true });
    await request(s.app).post(`/intents/${intent}/confirm`).send({});
    await request(s.app).post(`/intents/${intent}/confirm`).send({});
    expect(
      s.http.mock.calls.map((c) => c[2].headers?.["Idempotency-Key"]),
    ).toEqual([`wallet-${intent}`, `wallet-${intent}`]);
  });
  it("does not resubmit a saved result", async () => {
    const s = setup({ result: { id: target, status: "pending_compliance" } });
    const r = await request(s.app).post(`/intents/${intent}/confirm`).send({});
    expect(r.body.status).toBe("pending_compliance");
    expect(s.http).not.toHaveBeenCalled();
  });
  it("binds action tokens to the stored conversion command and never returns them", async () => {
    const s = setup({ family: "conversions" });
    const r = await request(s.app)
      .post(`/intents/${intent}/confirm`)
      .send({ to_currency: "BTC" });
    expect(r.status).toBe(200);
    expect(s.http.mock.calls[0][2].body).toEqual({
      action: "conversion.create",
      command: s.row.body,
    });
    expect(s.http.mock.calls[1][2].headers?.["X-Action-Token"]).toBe(
      "never-to-browser",
    );
    expect(JSON.stringify(r.body)).not.toContain("never-to-browser");
  });
});

import { readFileSync } from "node:fs";
import * as schemas from "../../backend/wallet-schemas.js";
it("validates the conversion preview regression fixture", () => {
  const example = JSON.parse(
    readFileSync("tests/fixtures/conversion-preview.json", "utf8"),
  );
  expect(example).toBeDefined();
  expect(
    schemas.conversionPreview.parse(example).indicative_price.price_type,
  ).toBe("indicative");
});

it("accepts nullable routing on a fiat funding endpoint", () => {
  const result = schemas.endpoint.parse({
    id,
    account_ref: `client-accounts/${id}`,
    rail_class: "fiat",
    status: "active",
    crypto_routing: null,
    fiat_routing: {
      asset: "EUR",
      fiat_rail: "sepa_credit_transfer",
      attribution_mode: "virtual_account",
      beneficiary_name: "Local fixture",
      reference: null,
      bank_details: {},
    },
    failure: null,
  });
  expect(result.fiat_routing?.asset).toBe("EUR");
});
it("refuses confirmation after recipient details change", async () => {
  const s = setup({ family: "withdrawals" });
  const recipient = {
    id: target,
    rail_class: "crypto",
    scope_ref: `clients/${id}`,
    status: "active",
    created_at: "2026-11-16",
    updated_at: "2026-11-16",
    crypto_routing: {
      asset: "EUR",
      network: "test",
      label: null,
      destination: { address: "original", memo: null },
    },
    fiat_routing: null,
  };
  Object.assign(s.row, { preview: { recipient } });
  s.http.mockImplementationOnce(async () => ({
    ...recipient,
    crypto_routing: {
      ...recipient.crypto_routing,
      destination: { address: "changed", memo: null },
    },
  }));
  const r = await request(s.app).post(`/intents/${intent}/confirm`).send({});
  expect(r.status).toBe(409);
  expect(r.body.code).toBe("recipient_changed");
  expect(s.http).toHaveBeenCalledTimes(1);
});

it("previews and retries a one-time crypto withdrawal with the same destination", async () => {
  const s = setup({ family: "withdrawals", attempted: true });
  const path = `/accounts/${id}/preview`;
  const address = "11111111111111111111111111111111";
  const input = {
    kind: "withdraw",
    rail: "crypto",
    amount: { value: "5", currency: "USDC" },
    inline_destination: { network: "solana", address, memo: "fixture-memo" },
  };
  await request(s.app).post(path).send({ ...input, destination: target }).expect(400);
  await request(s.app).post(path).send({ ...input, rail: "fiat" }).expect(400);
  await request(s.app).post(path).send(input).expect(409);
  s.http.mockImplementationOnce(async () => ({
    items: [{ code: "solana", active: true, assets: ["USDC"] }],
    next_page_token: null,
  }));
  const preview = await request(s.app).post(path).send(input).expect(200);
  expect(preview.body.command).toEqual(input);
  expect(s.http.mock.calls[1][0]).toBe(
    `/available-crypto-networks?direction=withdrawal&account_ref=client-accounts%2F${id}&asset=USDC&page_size=100`,
  );
  const insert = s.query.mock.calls.find(([sql]) => sql.startsWith("INSERT INTO wallet_intents"));
  const body = insert?.[1]?.[5];
  expect(body).toEqual({
    account_ref: `client-accounts/${id}`,
    rail: "crypto",
    amount: input.amount,
    network: "solana",
    destination: { address, memo: "fixture-memo" },
  });
  Object.assign(s.row, { body, preview: preview.body.preview });
  const recovered = await request(s.app).get(`/accounts/${id}/intents`).expect(200);
  expect(recovered.body.items[0].command).toEqual(input);

  s.http.mockClear();
  await request(s.app).post(`/intents/${intent}/confirm`).send({}).expect(200);
  expect(s.http.mock.calls.map(([upstream]) => upstream)).toEqual(["/action-tokens", "/withdrawals"]);
  expect(s.http.mock.calls[0][2].body).toEqual({ action: "withdrawal.create", command: body });
  expect(s.http.mock.calls[1][2]).toMatchObject({ body, headers: { "Idempotency-Key": `wallet-${intent}` } });
});

it("scopes fiat recipients by the authorized account instead of the pooled route owner", async () => {
  const s = setup();
  s.http.mockImplementationOnce(
    async () =>
      ({
        items: [
          {
            id: target,
            rail_class: "fiat",
            scope_ref: `platform-operators/${intent}`,
          },
        ],
        next_page_token: null,
      }) as never,
  );
  const r = await request(s.app).get(`/accounts/${id}/destinations?rail=fiat`);
  expect(r.status).toBe(200);
  expect(s.own).toHaveBeenCalledWith("human-only", expect.anything(), id);
  expect(s.http.mock.calls[0][0]).toContain(
    `account_ref=client-accounts%2F${id}`,
  );
});
it("rejects a crypto recipient list from another client", async () => {
  const s = setup();
  s.http.mockImplementationOnce(
    async () =>
      ({
        items: [
          { id: target, rail_class: "crypto", scope_ref: `clients/${target}` },
        ],
        next_page_token: null,
      }) as never,
  );
  expect(
    (await request(s.app).get(`/accounts/${id}/destinations?rail=crypto`))
      .status,
  ).toBe(409);
});
describe("crypto network availability", () => {
  function routes(responses: Record<string, unknown>, verified = true) {
    const record = { subject: id, clientRef: `clients/${id}`, accessToken: "human-only" };
    const http = vi.fn(async (path: string, _schema: unknown, opts: { body?: { routing?: { asset: string } } }) => {
      if (path === "/funding-endpoints") {
        if (opts.body?.routing?.asset === "ETH") throw new ApiError(409, "action_unavailable", "No route");
        return { id: target, rail_class: "crypto", status: "provisioning", account_ref: `client-accounts/${id}` };
      }
      const key = Object.keys(responses).find((prefix) => path.startsWith(prefix));
      if (!key) throw new Error(`Unexpected ${path}`);
      return responses[key];
    });
    const auth = {
      current: async () => record,
      edge: {
        authorizeAccount: async (_t: string, _r: unknown, a: string) => ({ id: a, status: "active" }),
        verification: async () => ({ status: verified ? "verified" : "not_verified", selfStartAllowed: false }),
        http: { request: (path: string, ...args: [unknown, { headers?: Record<string, string>; body?: unknown }]) =>
          path.startsWith("/legal/requirements?") ? Promise.resolve({ items: [] }) : http(path, ...args) },
      },
    } as unknown as Auth;
    const app = express();
    app.use(express.json(), walletRouter(auth, {} as pg.Pool));
    app.use((e: ApiError, _q: express.Request, r: express.Response, _n: express.NextFunction) =>
      r.status(e.status || 400).json({ code: e.code }));
    return { app, http };
  }
  const network = (code: string, assets: string[], active = true) => ({ code, display_name: code, active, assets });

  it("marks eligible withdrawal networks the account cannot use right now", async () => {
    const { app } = routes({
      "/eligible-crypto-networks?": {
        items: [network("ethereum", ["ETH", "USDC"]), network("solana", ["SOL"])],
        next_page_token: null,
      },
      "/available-crypto-networks?": { items: [network("ethereum", ["USDC"])], next_page_token: null },
    });
    const result = await request(app).get(`/accounts/${id}/crypto-withdrawal-networks`).expect(200);
    expect(result.body.items).toEqual([
      { ...network("ethereum", ["ETH", "USDC"]), available_assets: ["USDC"] },
      { ...network("solana", ["SOL"]), available_assets: [] },
    ]);
  });
  it("lists withdrawal networks without availability when it cannot be read", async () => {
    const { app } = routes({
      "/eligible-crypto-networks?": { items: [network("solana", ["SOL"])], next_page_token: null },
    });
    const result = await request(app).get(`/accounts/${id}/crypto-withdrawal-networks`).expect(200);
    expect(result.body.items).toEqual([network("solana", ["SOL"])]);
  });
  it("requests no deposit addresses before the customer is verified", async () => {
    const { app, http } = routes({}, false);
    const result = await request(app).post(`/accounts/${id}/endpoints/ensure`).send({}).expect(200);
    expect(result.body).toEqual({ verified: false, requested: [], failed: [] });
    expect(http).not.toHaveBeenCalled();
  });
  it("issues an address for every available route without one, with stable keys", async () => {
    const { app, http } = routes({
      "/available-crypto-networks?": {
        items: [
          network("ethereum", ["ETH", "USDC"]),
          network("solana", ["USDC"]),
          network("tron", ["USDT"], false),
        ],
        next_page_token: null,
      },
      "/funding-endpoints?": {
        items: [{
          id: target, rail_class: "crypto", status: "failed", account_ref: `client-accounts/${id}`,
          crypto_routing: { asset: "USDC", network: "solana" }, failure: { code: "x", retryable: true },
        }],
        next_page_token: null,
      },
    });
    const result = await request(app).post(`/accounts/${id}/endpoints/ensure`).send({}).expect(200);
    expect(result.body).toEqual({
      verified: true,
      requested: [{ asset: "USDC", network: "ethereum" }],
      failed: [{ asset: "ETH", network: "ethereum", code: "action_unavailable" }],
    });
    const posts = http.mock.calls.filter(([path]) => path === "/funding-endpoints");
    expect(posts.map(([, , opts]) => opts)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        token: "human-only",
        body: { rail_class: "crypto", account_ref: `client-accounts/${id}`, routing: { asset: "USDC", network: "ethereum" } },
        headers: { "Idempotency-Key": expect.stringMatching(/^[0-9a-f]{64}$/) },
      }),
    ]));
    expect(posts).toHaveLength(2);
    await request(app).post(`/accounts/${id}/endpoints/ensure`).send({}).expect(200);
    const keys = http.mock.calls.filter(([path]) => path === "/funding-endpoints")
      .map(([, , opts]) => (opts as { headers: Record<string, string> }).headers["Idempotency-Key"]);
    expect(new Set(keys).size).toBe(2);
  });
});
