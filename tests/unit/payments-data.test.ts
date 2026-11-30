import { afterEach, describe, expect, it } from "vitest";
import * as Frond from "@frondruntime/core";
import * as FrondTest from "@frondruntime/core/testing";
import { RequestError } from "../../frontend/src/api";
import { failureText, sourceError } from "../../frontend/src/data/DataBoundary";
import { SessionNode } from "../../frontend/src/data/session";
import {
  AccountAssetRoutes, CryptoDepositNetworks, CryptoWithdrawalNetworks, DepositAccess, DepositEndpointRequest,
  DepositInstructionRequest, FiatDepositInstructions, FiatPayoutMethods, FundingEndpoints, FundingReadiness,
  OperationRecord, PendingIntents, WithdrawalAssets, WithdrawalDestinations, WorkspaceBalances,
} from "../../frontend/src/data/payments";
import { createWalletClientStub, signedInSessionOverride, statusFixture, signedInFixture } from "../../frontend/src/data/testing";

const harnesses: FrondTest.FrondTestHarness[] = [];
afterEach(async () => {
  while (harnesses.length) await harnesses.pop()?.teardown();
});
function harnessWith(...specOverrides: Frond.Runtime.SpecOverride[]) {
  const harness = FrondTest.createFrondTestHarness({ specOverrides });
  harnesses.push(harness);
  return harness;
}
const capabilities = (...items: string[]) => ({ "GET /wallet/capabilities": { capabilities: items } });
const posts = (calls: { method: string }[]) => calls.filter(({ method }) => method === "POST");
const networks = [
  { code: "ethereum", display_name: "Ethereum", active: true, assets: ["USDC", "ETH"] },
  { code: "polygon", display_name: "Polygon", active: true, assets: ["USDC", "POL"] },
  { code: "old", display_name: "Old", active: false, assets: ["XRP"] },
];
const verificationRequired = () => {
  throw new RequestError(422, "client_verification_required");
};

describe("account catalog reads", () => {
  it("reads every page of each per-account list from its exact path", async () => {
    const api = createWalletClientStub({
      "GET /wallet/accounts/a/crypto-deposit-networks?view=eligible": networks,
      "GET /wallet/accounts/a/crypto-withdrawal-networks": networks,
      "GET /wallet/accounts/a/withdrawal-assets?rail=fiat": ["EUR"],
      "GET /wallet/accounts/a/fiat-payout-methods": [{ rail: "sepa", display_name: "SEPA", currencies: ["EUR"] }],
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const deposit = await harness.startNode(CryptoDepositNetworks, { accountId: "a", view: "eligible" });
    expect([...deposit.groups.keys()]).toEqual(["ETH", "POL", "USDC"]);
    expect(deposit.groups.get("USDC")?.map(({ channel }) => channel)).toEqual(["ethereum", "polygon"]);
    await harness.startNode(CryptoWithdrawalNetworks, { accountId: "a" });
    expect((await harness.startNode(WithdrawalAssets, { accountId: "a", rail: "fiat" })).result.items).toEqual(["EUR"]);
    expect((await harness.startNode(FiatPayoutMethods, { accountId: "a" })).currencies).toEqual(["EUR"]);
  });

  it("reads readiness only for customers who may read deposit details", async () => {
    const readiness = { routes: [{ rail: "swift", currency: "CHF", availability: "available", attribution_mode: "payment_reference", reasons: [] }] };
    const denied = createWalletClientStub({ ...capabilities() });
    const none = await harnessWith(denied.override, signedInSessionOverride()).startNode(FundingReadiness, { accountId: "a" });
    expect(none.result.routes).toEqual([]);
    expect(denied.calls.map(({ path }) => path)).toEqual(["/wallet/capabilities"]);
    const allowed = createWalletClientStub({ ...capabilities("deposit_instructions.read"), "GET /wallet/accounts/a/readiness": readiness });
    const node = await harnessWith(allowed.override, signedInSessionOverride()).startNode(FundingReadiness, { accountId: "a" });
    expect(node.fiatRoutes.map(({ key, eligible }) => [key, eligible])).toEqual([["CHF|swift", true]]);
  });
});

describe("funding endpoints", () => {
  it("issues missing crypto addresses before listing them, and retries only on an explicit refresh until verified", async () => {
    let verified = false;
    const api = createWalletClientStub({
      ...capabilities("funding_endpoints.read", "funding_endpoints.provision"),
      "POST /wallet/accounts/a/endpoints/ensure": () => ({ verified, requested: verified ? [{}] : [] }),
      "GET /wallet/accounts/a/endpoints?rail=crypto": [],
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const endpoints = await harness.startNode(FundingEndpoints, { accountId: "a", rail: "crypto" });
    expect(api.calls.slice(1).map(({ method, path }) => `${method} ${path}`)).toEqual([
      "POST /wallet/accounts/a/endpoints/ensure",
      "GET /wallet/accounts/a/endpoints?rail=crypto",
    ]);
    expect(posts(api.calls)[0]).toMatchObject({ body: {}, csrf: "csrf-test", key: undefined });
    await endpoints.actions.reload();
    expect(posts(api.calls)).toHaveLength(1);
    verified = true;
    await harness.node(FundingEndpoints, { accountId: "a", rail: "crypto" }).refresh();
    expect(posts(api.calls)).toHaveLength(2);
    expect(endpoints.result.issued).toBe(true);
    await harness.node(FundingEndpoints, { accountId: "a", rail: "crypto" }).refresh();
    expect(posts(api.calls)).toHaveLength(2);
  });

  it("still lists endpoints when issuing fails, and reads nothing without the capability", async () => {
    const api = createWalletClientStub({
      ...capabilities("funding_endpoints.read", "funding_endpoints.provision"),
      "POST /wallet/accounts/a/endpoints/ensure": () => {
        throw new RequestError(503, "upstream_unavailable");
      },
      "GET /wallet/accounts/a/endpoints?rail=crypto": [{ id: "e", status: "active", rail_class: "crypto" }],
    });
    const endpoints = await harnessWith(api.override, signedInSessionOverride())
      .startNode(FundingEndpoints, { accountId: "a", rail: "crypto" });
    expect(endpoints.result).toMatchObject({ issued: false, items: [{ id: "e" }] });

    const denied = createWalletClientStub({ ...capabilities() });
    const empty = await harnessWith(denied.override, signedInSessionOverride())
      .startNode(FundingEndpoints, { accountId: "a", rail: "fiat" });
    expect(empty.result.items).toEqual([]);
    expect(denied.calls).toHaveLength(1);
  });

  it("provisions with the caller's key and the session token, then commits the reread list", async () => {
    const items: unknown[] = [];
    const api = createWalletClientStub({
      ...capabilities("funding_endpoints.read"),
      "GET /wallet/accounts/a/endpoints?rail=fiat": () => items,
      "POST /wallet/accounts/a/endpoints": ({ body }) => {
        const endpoint = { id: "va", status: "provisioning", rail_class: "fiat", fiat_routing: (body as { routing: unknown }).routing };
        items.push(endpoint);
        return endpoint;
      },
    });
    const endpoints = await harnessWith(api.override, signedInSessionOverride())
      .startNode(FundingEndpoints, { accountId: "a", rail: "fiat" });
    await endpoints.actions.provision({ routing: { asset: "ARS", fiat_rail: "local_bank_transfer" }, key: "key-1" });
    expect(posts(api.calls)[0]).toMatchObject({
      body: { rail_class: "fiat", routing: { asset: "ARS", fiat_rail: "local_bank_transfer" } }, csrf: "csrf-test", key: "key-1",
    });
    expect(endpoints.provisioning).toBe(true);
  });

  it("surfaces a failed provision as the API error and keeps the list", async () => {
    const api = createWalletClientStub({
      ...capabilities("funding_endpoints.read"),
      "GET /wallet/accounts/a/endpoints?rail=crypto": [],
      "POST /wallet/accounts/a/endpoints": () => {
        throw new RequestError(409, "conflict");
      },
    });
    const endpoints = await harnessWith(api.override, signedInSessionOverride())
      .startNode(FundingEndpoints, { accountId: "a", rail: "crypto" });
    const error = await endpoints.actions.provision({ routing: { asset: "ETH", network: "ethereum" }, key: "k" })
      .catch((failure: unknown) => failure);
    expect(sourceError(error)).toMatchObject({ status: 409, code: "conflict" });
    expect(endpoints.result.items).toEqual([]);
  });
});

describe("deposit requests", () => {
  it("requests a crypto address once for a route without one", async () => {
    const items: unknown[] = [];
    const api = createWalletClientStub({
      ...capabilities("funding_endpoints.read"),
      "GET /wallet/accounts/a/endpoints?rail=crypto": () => items,
      "POST /wallet/accounts/a/endpoints": ({ body }) => {
        const { routing } = body as { routing: { asset: string; network: string } };
        const endpoint = { id: "p", status: "provisioning", rail_class: "crypto", crypto_routing: routing };
        items.push(endpoint);
        return endpoint;
      },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const args = { accountId: "a", rail: "crypto", asset: "POL", channel: "polygon", key: "key-1" } as const;
    const request = await harness.startNode(DepositEndpointRequest, args);
    expect(request.result.refused).toBe(false);
    expect(posts(api.calls)).toEqual([expect.objectContaining({
      path: "/wallet/accounts/a/endpoints", key: "key-1", csrf: "csrf-test",
      body: { rail_class: "crypto", routing: { asset: "POL", network: "polygon" } },
    })]);
    const endpoints = harness.readReady(harness.node(FundingEndpoints, { accountId: "a", rail: "crypto" })).node;
    expect(endpoints.cryptoEndpoint("POL|polygon")?.id).toBe("p");
    await harness.startNode(DepositEndpointRequest, { ...args, key: "key-2" });
    expect(posts(api.calls)).toHaveLength(1);
  });

  it("records a refusal pending verification as an outcome on the account's deposit access", async () => {
    const api = createWalletClientStub({
      ...capabilities("funding_endpoints.read"),
      "GET /wallet/accounts/a/endpoints?rail=crypto": [],
      "POST /wallet/accounts/a/endpoints": verificationRequired,
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const request = await harness.startNode(DepositEndpointRequest,
      { accountId: "a", rail: "crypto", asset: "USDC", channel: "polygon", key: "k" });
    expect(request.result.refused).toBe(true);
    const access = harness.readReady(harness.node(DepositAccess, { accountId: "a" })).node;
    expect(access.result.refused).toBe(true);
    await access.actions.reset();
    expect(access.result.refused).toBe(false);
  });

  it("fails on any other error and retries with the same key", async () => {
    let fail = true;
    const api = createWalletClientStub({
      ...capabilities("deposit_instructions.read"),
      "GET /wallet/accounts/a/fiat-deposit-instructions": () => fail ? [] : [{ id: "i", fiat_routing: { asset: "CHF", fiat_rail: "swift" } }],
      "POST /wallet/accounts/a/fiat-deposit-instructions": () => {
        if (fail) throw new RequestError(502, "upstream_unavailable");
        fail = false;
        return { id: "i", fiat_routing: { asset: "CHF", fiat_rail: "swift" } };
      },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const request = harness.node(DepositInstructionRequest, { accountId: "a", asset: "CHF", fiatRail: "swift", key: "key-1" });
    await request.ensureReady().catch(() => undefined);
    expect(failureText(harness.readError(request).error)).toBe(failureText(new RequestError(502, "upstream_unavailable")));
    fail = false;
    await request.ensureReady();
    expect(posts(api.calls).map(({ key, body }) => [key, body])).toEqual([
      ["key-1", { asset: "CHF", fiat_rail: "swift" }],
      ["key-1", { asset: "CHF", fiat_rail: "swift" }],
    ]);
    const instructions = harness.readReady(harness.node(FiatDepositInstructions, { accountId: "a" })).node;
    expect(instructions.current().map(({ id }) => id)).toEqual(["i"]);
  });
});

describe("account asset routes", () => {
  const routes = {
    ...capabilities("funding_endpoints.read"),
    "GET /wallet/catalog/fiat": { items: ["USD", "EUR"], next_page_token: null },
    "GET /wallet/accounts/a/crypto-deposit-networks?view=eligible": networks,
    "GET /wallet/accounts/a/readiness": { routes: [
      { rail: "sepa", currency: "EUR", availability: "available", reasons: [] },
      { rail: "fedwire", currency: "USD", availability: "unavailable", reasons: [{ source: "runtime", code: "fiat_party_not_supported" }] },
    ] },
    "GET /wallet/accounts/a/fiat-payout-methods": [{ rail: "chaps", display_name: "CHAPS", currencies: ["GBP", "EUR"] }],
  };

  it("offers catalog fiat without an available route, and payout currencies only with withdrawal access", async () => {
    const api = createWalletClientStub(routes);
    const harness = harnessWith(api.override, signedInSessionOverride());
    const depositOnly = await harness.startNode(AccountAssetRoutes, { accountId: "a", payouts: false });
    expect([...depositOnly.choices]).toEqual([["ETH", "crypto"], ["POL", "crypto"], ["USDC", "crypto"], ["USD", "fiat"], ["EUR", "fiat"]]);
    expect(api.calls.some(({ path }) => path.endsWith("fiat-payout-methods"))).toBe(false);
    const withPayouts = await harness.startNode(AccountAssetRoutes, { accountId: "a", payouts: true });
    expect(withPayouts.choices.get("GBP")).toBe("fiat");
  });

  it("fails as one unit with the API error and reloads every read", async () => {
    let fail = true;
    const api = createWalletClientStub({
      ...routes,
      "GET /wallet/accounts/a/readiness": () => {
        if (fail) throw new RequestError(503, "upstream_unavailable");
        return { routes: [] };
      },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const node = harness.node(AccountAssetRoutes, { accountId: "a", payouts: false });
    await node.ensureReady().catch(() => undefined);
    expect(failureText(harness.readError(node).error)).toBe(failureText(new RequestError(503, "upstream_unavailable")));
    fail = false;
    await node.ensureReady();
    const before = api.calls.length;
    await harness.readReady(node).node.actions.reload();
    expect(api.calls.slice(before).map(({ path }) => path).sort()).toEqual([
      "/wallet/accounts/a/crypto-deposit-networks?view=eligible",
      "/wallet/accounts/a/readiness",
      "/wallet/catalog/fiat",
    ]);
  });
});

describe("workspace balances", () => {
  it("reads each account's shared balances and shows their latest figures", async () => {
    let available = "5";
    const api = createWalletClientStub({
      "GET /accounts/a/balances": () => ({ items: [{ asset: "USD", available, held: "0", total: available }] }),
      "GET /accounts/b/balances": { items: [] },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const workspace = await harness.startNode(WorkspaceBalances, { accountIds: ["a", "b"] });
    expect([workspace.available("a", "USD"), workspace.available("b", "USD"), workspace.available("c", "USD")])
      .toEqual(["5", "0", undefined]);
    available = "7";
    await harness.readReady(harness.node(
      (await import("../../frontend/src/data/wallet")).AccountBalances, { accountId: "a" })).node.actions.reload();
    expect(workspace.available("a", "USD")).toBe("7");
  });
});

describe("operations", () => {
  it("previews without a key, confirms an intent and rereads the unconfirmed operations", async () => {
    let pending: unknown[] = [];
    const api = createWalletClientStub({
      "GET /wallet/accounts/a/intents": () => ({ items: pending }),
      "POST /wallet/accounts/a/preview": ({ body }) => ({ id: "intent", command: body, preview: {} }),
      "POST /wallet/intents/intent/confirm": () => {
        pending = [{ id: "intent" }];
        return { id: "op", status: "requested", principal_amount: { value: "1", currency: "USD" } };
      },
    });
    const intents = await harnessWith(api.override, signedInSessionOverride()).startNode(PendingIntents, { accountId: "a" });
    const body = { kind: "convert", amount: { value: "1", currency: "USD" }, to: "EUR" };
    expect((await intents.actions.preview(body)).id).toBe("intent");
    expect(intents.result.items).toEqual([]);
    expect((await intents.actions.confirm({ intentId: "intent" }))?.id).toBe("op");
    expect(posts(api.calls)).toEqual([
      expect.objectContaining({ path: "/wallet/accounts/a/preview", body, csrf: "csrf-test", key: undefined }),
      expect.objectContaining({ path: "/wallet/intents/intent/confirm", body: {}, csrf: "csrf-test", key: undefined }),
    ]);
    expect(intents.result.items).toEqual([{ id: "intent" }]);
  });

  it("surfaces a refused confirmation as the API error without changing the result", async () => {
    const api = createWalletClientStub({
      "GET /wallet/accounts/a/intents": { items: [] },
      "POST /wallet/intents/intent/confirm": verificationRequired,
    });
    const intents = await harnessWith(api.override, signedInSessionOverride()).startNode(PendingIntents, { accountId: "a" });
    const error = await intents.actions.confirm({ intentId: "intent" }).catch((failure: unknown) => failure);
    expect(sourceError(error)).toMatchObject({ code: "client_verification_required" });
    expect(api.calls.filter(({ path }) => path.endsWith("/intents"))).toHaveLength(1);
  });

  it("keeps the same intent across step-up, a wrong code, and confirmation", async () => {
    let verified = false;
    const api = createWalletClientStub({
      "GET /wallet/accounts/a/intents": { items: [] },
      "POST /wallet/intents/intent/confirm": () => {
        if (!verified) throw new RequestError(428, "step_up_required");
        return { id: "confirmed", status: "requested" };
      },
      "POST /auth/step-up": ({ body }: { body: unknown }) => {
        if ((body as { code: string }).code !== "123456") throw new RequestError(400, "invalid_mfa_code");
        verified = true;
        return { state: "verified" };
      },
    });
    const intents = await harnessWith(api.override, signedInSessionOverride()).startNode(PendingIntents, { accountId: "a" });
    await expect(intents.actions.confirm({ intentId: "intent" })).resolves.toBeNull();
    expect(intents.result.challenge).toEqual({ type: "two_factor", intentId: "intent" });
    const wrongIntent = await intents.actions.solveChallenge({ intentId: "other", code: "123456" }).catch(sourceError);
    expect(wrongIntent).toMatchObject({ code: "preview_expired" });
    const wrongCode = await intents.actions.solveChallenge({ intentId: "intent", code: "000000" }).catch(sourceError);
    expect(wrongCode).toMatchObject({ code: "invalid_mfa_code" });
    expect(intents.result.challenge?.intentId).toBe("intent");
    await expect(intents.actions.solveChallenge({ intentId: "intent", code: "123456" })).resolves.toMatchObject({ id: "confirmed" });
    expect(intents.result.challenge).toBeNull();
    expect(api.calls.filter(call => call.method === "POST").map(call => [call.path, call.csrf])).toEqual([
      ["/wallet/intents/intent/confirm", "csrf-test"], ["/auth/step-up", "csrf-test"],
      ["/auth/step-up", "csrf-test"], ["/wallet/intents/intent/confirm", "csrf-test"],
    ]);
  });

  it("saves, edits and changes recipients with the caller's keys, then rereads the list", async () => {
    const items = [{ id: "r", rail_class: "crypto", status: "active" }];
    const api = createWalletClientStub({
      "GET /wallet/accounts/a/destinations?rail=crypto": () => items,
      "POST /wallet/accounts/a/destinations": ({ body }) => {
        const recipient = { ...(body as object), id: "n", status: "active" };
        items.push(recipient as typeof items[number]);
        return recipient;
      },
      "POST /wallet/accounts/a/destinations/n/edit?rail=crypto": ({ body }) => ({ ...(body as object), id: "n" }),
      "POST /wallet/accounts/a/destinations/r/disable?rail=crypto": () => {
        items[0].status = "disabled";
        return items[0];
      },
    });
    const destinations = await harnessWith(api.override, signedInSessionOverride())
      .startNode(WithdrawalDestinations, { accountId: "a", rail: "crypto" });
    await destinations.actions.save({ body: { rail_class: "crypto" }, key: "add" });
    await destinations.actions.save({ body: { rail_class: "crypto" }, key: "edit", id: "n" });
    await destinations.actions.change({ id: "r", action: "disable", key: "disable" });
    expect(posts(api.calls).map(({ path, key, csrf, body }) => [path, key, csrf, body])).toEqual([
      ["/wallet/accounts/a/destinations", "add", "csrf-test", { rail_class: "crypto" }],
      ["/wallet/accounts/a/destinations/n/edit?rail=crypto", "edit", "csrf-test", { rail_class: "crypto" }],
      ["/wallet/accounts/a/destinations/r/disable?rail=crypto", "disable", "csrf-test", {}],
    ]);
    expect(destinations.active.map(({ id }) => id)).toEqual(["n"]);
  });

  it("cancels an operation with the caller's key and commits the reread operation", async () => {
    let status = "requested";
    const api = createWalletClientStub({
      "GET /wallet/accounts/a/operations/withdrawals/w": () => ({ id: "w", status, principal_amount: { value: "8", currency: "USD" } }),
      "POST /wallet/accounts/a/operations/withdrawals/w/cancel": () => {
        status = "cancelled";
        return {};
      },
    });
    const operation = await harnessWith(api.override, signedInSessionOverride())
      .startNode(OperationRecord, { accountId: "a", family: "withdrawals", id: "w" });
    expect(operation.cancellable).toBe(true);
    await operation.actions.cancel({ key: "cancel-1" });
    expect(posts(api.calls)[0]).toMatchObject({ body: {}, csrf: "csrf-test", key: "cancel-1" });
    expect(operation.result.status).toBe("cancelled");
    expect(operation.cancellable).toBe(false);
  });
});

describe("session boundary", () => {
  it("evicts payment data, including fan-out nodes, with the session's dependents", async () => {
    let customer = "first";
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedInFixture({ principal: { id: customer, display_name: null, email: null } }),
      "GET /accounts/a/balances": () => ({ items: [{ asset: customer, available: "1", held: "0", total: "1" }] }),
    });
    const harness = harnessWith(api.override);
    const workspace = await harness.startNode(WorkspaceBalances, { accountIds: ["a"] });
    expect(workspace.available("a", "first")).toBe("1");
    customer = "second";
    const session = harness.node(SessionNode, Frond.Args.none);
    await session.actions.refresh();
    await session.evict("dependents", "test");
    const next = await harness.startNode(WorkspaceBalances, { accountIds: ["a"] });
    expect(next.available("a", "second")).toBe("1");
  });
});
