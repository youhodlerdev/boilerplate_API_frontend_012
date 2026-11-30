import { afterEach, describe, expect, it, vi } from "vitest";
import * as Frond from "@frondruntime/core";
import * as FrondTest from "@frondruntime/core/testing";
import { RequestError } from "../../frontend/src/api";
import { sourceError } from "../../frontend/src/data/DataBoundary";
import { SessionNode } from "../../frontend/src/data/session";
import { announceSignOut } from "../../frontend/src/data/sessionEvents";
import {
  createWalletClientStub, signedInFixture, signedInSessionOverride, statusFixture,
} from "../../frontend/src/data/testing";
import { WalletApi } from "../../frontend/src/data/transport";
import { seal } from "../../frontend/src/sensitive";
import {
  AccountBalances, AccountHistory, balanceRefreshMs, ClientAccount, ClientAccounts, CustomerVerification,
  FiatAssetCatalog, NetworkCatalog, PairCatalog, WalletCapabilities,
} from "../../frontend/src/data/wallet";

const harnesses: FrondTest.FrondTestHarness[] = [];
afterEach(async () => {
  while (harnesses.length) await harnesses.pop()?.teardown();
  vi.unstubAllGlobals();
});
function harnessWith(...specOverrides: Frond.Runtime.SpecOverride[]) {
  const harness = FrondTest.createFrondTestHarness({ specOverrides });
  harnesses.push(harness);
  return harness;
}

describe("session node", () => {
  it("reads the status and session, and leaves sessions alone while they are not configured", async () => {
    const api = createWalletClientStub({
      "GET /status": statusFixture({ sessions: false }),
    });
    const session = await harnessWith(api.override).startNode(SessionNode, Frond.Args.none);
    expect(session.result).toMatchObject({ session: null, generation: 0, cleared: 0 });
    expect(api.calls.map(({ path }) => path)).toEqual(["/status"]);
  });

  it("keeps an MFA challenge token for the next step, then opens a new generation for the signed-in customer", async () => {
    let signedIn = false;
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedIn ? signedInFixture() : { state: "anonymous", csrfToken: "anonymous-csrf" },
      "POST /auth/login": { state: "mfa_required", csrfToken: "challenge-csrf" },
      "POST /auth/mfa": () => {
        signedIn = true;
        return { state: "authenticated", csrfToken: "csrf-test" };
      },
    });
    const harness = harnessWith(api.override);
    const session = await harness.startNode(SessionNode, Frond.Args.none);
    expect((await session.actions.signIn({ email: "a", password: seal("b") })).state).toBe("mfa_required");
    expect(session.result).toMatchObject({ challenge: "challenge-csrf", generation: 0 });
    // The updater kept the unchanged status and session from its draft; they stay readable.
    expect(session.result).toMatchObject({ status: { integration: "configured" }, session: { state: "anonymous" } });
    await session.actions.verifyMfa({ code: "123456" });
    expect(api.calls.filter(({ method }) => method === "POST").map(({ path, csrf }) => [path, csrf])).toEqual([
      ["/auth/login", "anonymous-csrf"],
      ["/auth/mfa", "challenge-csrf"],
    ]);
    expect(session.result).toMatchObject({ challenge: null, generation: 1, cleared: 0 });
    expect(session.result.session?.state).toBe("authenticated");
    await session.actions.acknowledgeCleared(1);
    expect(session.result.cleared).toBe(1);
  });

  it("signs out with the session token and keeps the sign-out notice", async () => {
    let signedIn = true;
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedIn ? signedInFixture() : { state: "anonymous", csrfToken: "anonymous-csrf" },
      "POST /auth/logout": () => {
        signedIn = false;
        return { upstreamRevoked: true };
      },
    });
    const session = await harnessWith(api.override).startNode(SessionNode, Frond.Args.none);
    await session.actions.signOut();
    expect(api.calls.find(({ path }) => path === "/auth/logout")?.csrf).toBe("csrf-test");
    expect(session.result).toMatchObject({ notice: "You have signed out.", generation: 1 });
  });

  it("evicts session dependents so the next generation reads fresh data", async () => {
    let customer = "first";
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedInFixture({ principal: { id: customer, display_name: null, email: null } }),
      "GET /wallet/capabilities": () => ({ capabilities: [customer] }),
    });
    const harness = harnessWith(api.override);
    const capabilities = await harness.startNode(WalletCapabilities, Frond.Args.none);
    expect(capabilities.result.capabilities).toEqual(["first"]);
    customer = "second";
    const session = harness.node(SessionNode, Frond.Args.none);
    await session.actions.refresh();
    await session.evict("dependents", "test");
    const next = await harness.startNode(WalletCapabilities, Frond.Args.none);
    expect(next.result.capabilities).toEqual(["second"]);
  });

  it("ends the session when a request elsewhere in the tab finds it gone, and stops listening once released", async () => {
    vi.stubGlobal("window", new EventTarget());
    let signedIn = true;
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedIn ? signedInFixture() : { state: "anonymous", csrfToken: "anonymous-csrf" },
    });
    const harness = harnessWith(api.override);
    const session = harness.node(SessionNode, Frond.Args.none);
    await session.ensureReady();
    const live = await session.acquireLiveLease("manual", "test");
    expect(live._tag).toBe("Held");
    signedIn = false;
    window.dispatchEvent(new Event("session-lost"));
    const ended = await harness.waitForNodeRead(session, (read) => read._tag === "Ready" && read.result.session?.state === "anonymous");
    if (ended._tag !== "Ready") throw new Error("Expected a ready session.");
    expect(ended.result).toMatchObject({ notice: "Your session has ended. Sign in again.", generation: 1 });

    if (live._tag === "Held") await live.lease.dispose();
    const reads = api.calls.length;
    window.dispatchEvent(new Event("session-lost"));
    await harness.waitForIdle();
    expect(api.calls).toHaveLength(reads);
  });

  it("ends the session when another tab signs out", async () => {
    vi.stubGlobal("window", new EventTarget());
    let signedIn = true;
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedIn ? signedInFixture() : { state: "anonymous", csrfToken: "anonymous-csrf" },
    });
    const harness = harnessWith(api.override);
    const session = harness.node(SessionNode, Frond.Args.none);
    await session.ensureReady();
    await session.acquireLiveLease("manual", "test");
    signedIn = false;
    announceSignOut();
    const ended = await harness.waitForNodeRead(session, (read) => read._tag === "Ready" && read.result.session?.state === "anonymous");
    if (ended._tag !== "Ready") throw new Error("Expected a ready session.");
    expect(ended.result).toMatchObject({ notice: "Your session has ended. Sign in again.", generation: 1 });
  });
});

describe("wallet data nodes", () => {
  it("shares one balance read per account and refreshes the shared result", async () => {
    let total = 1;
    const api = createWalletClientStub({
      "GET /accounts/a/balances": () => ({ items: [{ asset: "USD", available: "0", held: "0", total: String(total++) }] }),
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const card = harness.node(AccountBalances, { accountId: "a" });
    const overview = harness.node(AccountBalances, { accountId: "a" });
    await Promise.all([card.ensureReady(), overview.ensureReady()]);
    expect(card.nodeId).toBe(overview.nodeId);
    expect(api.calls).toHaveLength(1);
    await card.actions.reload();
    expect(harness.readReady(overview).result.items[0].total).toBe("2");
  });

  it("re-reads shown balances on each visible tick, keeps the last figures when a tick fails, and stops when no longer shown", async () => {
    const timers: { run: () => void; delay: number; cleared: boolean }[] = [];
    const page = { visibilityState: "visible" };
    vi.stubGlobal("document", page);
    vi.stubGlobal("window", {
      setInterval: (run: () => void, delay: number) => timers.push({ run, delay, cleared: false }),
      clearInterval: (id: number) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
    });
    let total = "1";
    let fail = false;
    const api = createWalletClientStub({
      "GET /accounts/a/balances": () => {
        if (fail) throw new RequestError(502, "upstream_unavailable");
        return { items: [{ asset: "USD", available: total, held: "0", total }] };
      },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const handle = harness.node(AccountBalances, { accountId: "a" });
    await handle.ensureReady();
    const live = await handle.acquireLiveLease("manual", "test");
    expect(live._tag).toBe("Held");
    expect(timers).toMatchObject([{ delay: balanceRefreshMs, cleared: false }]);
    // Another view starts observing: the running timer keeps its schedule instead of restarting.
    const secondView = await handle.acquireLiveLease("mobx", "second view");
    expect(timers).toMatchObject([{ cleared: false }]);
    if (secondView._tag === "Held") await secondView.lease.dispose();
    expect(timers).toMatchObject([{ cleared: false }]);

    total = "2";
    timers[0].run();
    await harness.waitForNodeRead(handle, (read) => read._tag === "Ready" && read.node.balance("USD")?.total === "2");

    page.visibilityState = "hidden";
    total = "3";
    timers[0].run();
    await harness.waitForIdle();
    expect(api.calls).toHaveLength(2);

    page.visibilityState = "visible";
    fail = true;
    timers[0].run();
    await harness.waitForIdle();
    expect(api.calls).toHaveLength(3);
    expect(harness.readReady(handle).node.balance("USD")?.total).toBe("2");

    if (live._tag === "Held") await live.lease.dispose();
    expect(timers[0].cleared).toBe(true);
  });

  it("reads catalogs, one account and an account's history from their exact paths", async () => {
    const api = createWalletClientStub({
      "GET /wallet/catalog/networks": [
        { code: "ethereum", display_name: "Ethereum", active: true, assets: ["ETH", "USDC"] },
        { code: "polygon", display_name: "Polygon", active: true, assets: ["POL", "USDC"] },
      ],
      "GET /wallet/catalog/pairs": [
        { id: "p1", source_currency: "EUR", target_currency: "BTC", min_source_amount: "1", max_source_amount: "9", active: true },
        { id: "p2", source_currency: "EUR", target_currency: "XRP", min_source_amount: "1", max_source_amount: "9", active: false },
      ],
      "GET /wallet/catalog/fiat": ["EUR", "CHF"],
      "GET /accounts": [{ id: "a", status: "active" }, { id: "b", status: "suspended" }],
      "GET /accounts/a%2Fb": { id: "a/b", display_name: "Shared", status: "active" },
      "GET /accounts/a/history?family=deposits": [{ id: "op-1" }],
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    expect([...(await harness.startNode(NetworkCatalog, Frond.Args.none)).assets]).toEqual(["ETH", "USDC", "POL"]);
    expect((await harness.startNode(PairCatalog, Frond.Args.none)).active.map(({ id }) => id)).toEqual(["p1"]);
    expect((await harness.startNode(FiatAssetCatalog, Frond.Args.none)).result.items).toEqual(["EUR", "CHF"]);
    expect((await harness.startNode(ClientAccounts, Frond.Args.none)).active.map(({ id }) => id)).toEqual(["a"]);
    expect((await harness.startNode(ClientAccount, { accountId: "a/b" })).result.display_name).toBe("Shared");
    expect((await harness.startNode(AccountHistory, { accountId: "a", family: "deposits" })).result.items)
      .toEqual([{ id: "op-1" }]);
  });

  it("surfaces the API error behind a failed read and retries on demand", async () => {
    let fail = true;
    const api = createWalletClientStub({
      "GET /wallet/capabilities": () => {
        if (fail) throw new RequestError(502, "upstream_unavailable");
        return { capabilities: ["accounts.create"] };
      },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const capabilities = harness.node(WalletCapabilities, Frond.Args.none);
    await capabilities.ensureReady().catch(() => undefined);
    const error = sourceError(harness.readError(capabilities).error);
    expect(error).toBeInstanceOf(RequestError);
    expect(error).toMatchObject({ status: 502, code: "upstream_unavailable" });
    fail = false;
    await capabilities.ensureReady();
    expect(harness.readReady(capabilities).node.can("accounts.create")).toBe(true);
  });

  it("creates an account with the caller's key and the session token, then rereads the list", async () => {
    const accounts = [{ id: "a", display_name: "Main", status: "active" }];
    const api = createWalletClientStub({
      "GET /accounts": () => accounts,
      "POST /accounts": ({ body }) => {
        const account = { id: "b", display_name: (body as { display_name: string }).display_name, status: "active" };
        accounts.push(account);
        return account;
      },
    });
    const list = await harnessWith(api.override, signedInSessionOverride()).startNode(ClientAccounts, Frond.Args.none);
    const created = await list.actions.create({ name: "Reserve", key: "key-1" });
    expect(created.id).toBe("b");
    expect(api.calls.find(({ method }) => method === "POST")).toMatchObject({ csrf: "csrf-test", key: "key-1" });
    expect(list.result.items.map(({ id }) => id)).toEqual(["a", "b"]);
  });

  it("starts verification with the session token and leaves the status read alone", async () => {
    const api = createWalletClientStub({
      "GET /verification": { status: "not_verified", linkAvailable: false, canStart: true },
      "POST /verification/start": { verification_link: "https://verify.example.test/x" },
    });
    const verification = await harnessWith(api.override, signedInSessionOverride())
      .startNode(CustomerVerification, Frond.Args.none);
    const result = await verification.actions.start({ applicant_type: "individual", country: "CH" });
    expect(result.verification_link).toContain("verify.example.test");
    expect(api.calls.at(-1)).toMatchObject({ path: "/verification/start", csrf: "csrf-test" });
    expect(verification.verified).toBe(false);
  });
});

describe("wallet client stub", () => {
  it("holds a request until released, keeps a decision made before it arrives, and rejects an aborted one", async () => {
    const api = createWalletClientStub({ "GET /a": { ok: true } });
    const signal = () => new AbortController().signal;

    const held = api.hold("GET /a");
    const answer = api.client.get("/a", signal());
    expect((await held.arrived).path).toBe("/a");
    held.release();
    await expect(answer).resolves.toEqual({ ok: true });

    const early = api.hold("GET /a");
    early.fail(new RequestError(503, "upstream_unavailable"));
    await expect(api.client.get("/a", signal())).rejects.toMatchObject({ code: "upstream_unavailable" });

    api.hold("GET /a");
    const aborted = new AbortController();
    aborted.abort();
    await expect(api.client.get("/a", aborted.signal)).rejects.toMatchObject({ name: "AbortError" });

    const inFlight = api.hold("GET /a");
    const cancelled = new AbortController();
    const cancelling = api.client.get("/a", cancelled.signal);
    await inFlight.arrived;
    cancelled.abort();
    await expect(cancelling).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("wallet transport", () => {
  /** Answers BFF paths from `pages` and records each requested URL. */
  const serve = (pages: Record<string, unknown>) => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      if (!(url in pages)) throw new Error(`Unexpected request: ${url}`);
      return new Response(JSON.stringify(pages[url]), { status: 200 });
    });
    return urls;
  };

  it("follows every page cursor, keeping the path's own query, and answers one page without a cursor", async () => {
    const urls = serve({
      "/api/accounts/a/history?family=deposits": { items: [{ id: "1" }], next_page_token: "p 2" },
      "/api/accounts/a/history?family=deposits&page_token=p%202": { items: [{ id: "2" }], next_page_token: null },
    });
    const { client } = (await harnessWith().startNode(WalletApi, Frond.Args.none)).result;
    const page = await client.getAll<{ id: string }>("/accounts/a/history?family=deposits", new AbortController().signal);
    expect(page).toEqual({ items: [{ id: "1" }, { id: "2" }], next_page_token: null });
    expect(urls).toHaveLength(2);
  });

  it("stops on a repeated cursor instead of reading forever", async () => {
    serve({
      "/api/accounts": { items: [{ id: "a" }], next_page_token: "loop" },
      "/api/accounts?page_token=loop": { items: [{ id: "b" }], next_page_token: "loop" },
    });
    const { client } = (await harnessWith().startNode(WalletApi, Frond.Args.none)).result;
    await expect(client.getAll("/accounts", new AbortController().signal)).rejects.toThrow("Repeated page cursor");
  });
});
