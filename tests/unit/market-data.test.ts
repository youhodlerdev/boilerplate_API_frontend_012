import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Frond from "@frondruntime/core";
import * as FrondTest from "@frondruntime/core/testing";
import { RequestError } from "../../frontend/src/api";
import { sourceError } from "../../frontend/src/data/DataBoundary";
import {
  AccountPrices, chartPath, chartRefreshMs, DisplayPrices, displayPriceArgs, MarketChart, pricePath,
} from "../../frontend/src/data/market";
import { SessionNode } from "../../frontend/src/data/session";
import { createWalletClientStub, signedInSessionOverride, type ClientCall } from "../../frontend/src/data/testing";

const harnesses: FrondTest.FrondTestHarness[] = [];
afterEach(async () => {
  while (harnesses.length) await harnesses.pop()?.teardown();
});
function harnessWith(...specOverrides: Frond.Runtime.SpecOverride[]) {
  const harness = FrondTest.createFrondTestHarness({ specOverrides });
  harnesses.push(harness);
  return harness;
}

// The price node's leaf capability: an in-memory stand-in for the browser's sessionStorage.
let storage: Map<string, string>;
beforeEach(() => {
  storage = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Answers every price request with a quote for each asset asked, in the asked quote currency. */
const quote = (rate = "2", expires_at?: number) => ({ path }: ClientCall) => {
  const query = new URL(path, "https://wallet.test").searchParams;
  return {
    quote_asset: query.get("quote_asset"),
    prices: query.get("assets")!.split(",").map((asset) => ({ asset, price: rate, change_24h: null })),
    ...(expires_at ? { expires_at } : {}),
  };
};

describe("display price plan", () => {
  it("orders accounts, drops the quote currency and duplicates, and skips accounts with nothing to price", () => {
    expect(displayPriceArgs([
      { id: "b", assets: ["SOL", "USD", "BTC", "SOL"] },
      { id: "a", assets: ["ETH"] },
      { id: "c", assets: ["USD"] },
    ], "USD")).toEqual({
      quote: "USD",
      accounts: [{ accountId: "a", assets: ["ETH"] }, { accountId: "b", assets: ["BTC", "SOL"] }],
    });
  });
});

describe("account prices", () => {
  it("asks for at most fifty assets per request and keys stored quotes by viewer and path", async () => {
    const assets = Array.from({ length: 51 }, (_, index) => `A${String(index).padStart(2, "0")}`);
    const first = pricePath("acc/1", "EUR", assets.slice(0, 50));
    const second = pricePath("acc/1", "EUR", assets.slice(50));
    const api = createWalletClientStub({ [`GET ${first}`]: quote(), [`GET ${second}`]: quote() });
    const prices = await harnessWith(api.override, signedInSessionOverride())
      .startNode(AccountPrices, { accountId: "acc/1", quote: "EUR", assets });
    expect(first).toMatch(/^\/wallet\/accounts\/acc%2F1\/prices\?quote_asset=EUR&assets=A00%2CA01%2C/);
    expect(api.calls.map(({ path }) => path).sort()).toEqual([first, second].sort());
    expect(prices.price("A50")?.price).toBe("2");
    expect([...storage.keys()].sort()).toEqual([`projectspodone.quote.principal-1.${first}`, `projectspodone.quote.principal-1.${second}`].sort());
  });

  it("reuses a stored quote until it expires, so a reload keeps the valuation it showed", async () => {
    const path = pricePath("a", "EUR", ["USDC"]);
    let rate = "0.92";
    const api = createWalletClientStub({ [`GET ${path}`]: (call: ClientCall) => quote(rate, Date.now() + 60_000)(call) });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const handle = harness.node(AccountPrices, { accountId: "a", quote: "EUR", assets: ["USDC"] });
    await handle.ensureReady();
    rate = "1.20";
    await handle.evict("self", "test");
    await handle.ensureReady();
    expect(harness.readReady(handle).node.price("USDC")?.price).toBe("0.92");
    expect(api.calls).toHaveLength(1);

    // An expired quote is read again.
    const [key] = storage.keys();
    storage.set(key, JSON.stringify({ ...JSON.parse(storage.get(key)!), expiresAt: Date.now() - 1 }));
    const reload = harness.readReady(handle).node;
    await reload.actions.reload();
    expect(reload.price("USDC")?.price).toBe("1.20");
    expect(api.calls).toHaveLength(2);
  });

  it("leaves assets unpriced when a request fails or answers another currency, and asks again within a minute", async () => {
    const failing = pricePath("a", "EUR", ["BTC"]);
    const mismatched = pricePath("b", "EUR", ["ETH"]);
    const api = createWalletClientStub({
      [`GET ${failing}`]: () => { throw new RequestError(502, "upstream_unavailable"); },
      [`GET ${mismatched}`]: { quote_asset: "USD", prices: [{ asset: "ETH", price: "1", change_24h: null }] },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const before = Date.now();
    for (const [accountId, asset] of [["a", "BTC"], ["b", "ETH"]]) {
      const prices = await harness.startNode(AccountPrices, { accountId, quote: "EUR", assets: [asset] });
      expect(prices.price(asset)).toBeUndefined();
      expect(prices.result.refreshAt).toBeGreaterThanOrEqual(before + 60_000);
      expect(prices.result.refreshAt).toBeLessThan(before + 120_000);
    }
    expect(storage.size).toBe(0);
  });
});

describe("display prices", () => {
  it("shares one price read per account between views and maps prices by account and asset", async () => {
    const pathA = pricePath("a", "USD", ["BTC", "SOL"]);
    const pathB = pricePath("b", "USD", ["ETH"]);
    const api = createWalletClientStub({ [`GET ${pathA}`]: quote("3"), [`GET ${pathB}`]: quote("4") });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const portfolio = await harness.startNode(DisplayPrices, displayPriceArgs([
      { id: "a", assets: ["SOL", "BTC"] }, { id: "b", assets: ["ETH"] },
    ], "USD"));
    const card = await harness.startNode(DisplayPrices, displayPriceArgs([{ id: "a", assets: ["BTC", "SOL", "USD"] }], "USD"));
    expect(api.calls.map(({ path }) => path).sort()).toEqual([pathA, pathB].sort());
    expect(portfolio.prices.get("b")?.get("ETH")?.price).toBe("4");
    expect(card.prices.get("a")?.get("SOL")?.price).toBe("3");
    expect([...card.prices.keys()]).toEqual(["a"]);
  });

  it("needs no request when nothing is priced", async () => {
    const api = createWalletClientStub();
    const prices = await harnessWith(api.override, signedInSessionOverride())
      .startNode(DisplayPrices, displayPriceArgs([{ id: "a", assets: ["USD"] }], "USD"));
    expect(prices.prices.size).toBe(0);
    expect(api.calls).toEqual([]);
  });

  it("is evicted with the session's dependents, so a new sign-in never sees earlier quotes", async () => {
    const path = pricePath("a", "USD", ["BTC"]);
    const api = createWalletClientStub({ [`GET ${path}`]: quote() });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const args = displayPriceArgs([{ id: "a", assets: ["BTC"] }], "USD");
    await harness.startNode(DisplayPrices, args);
    await harness.node(SessionNode, Frond.Args.none).evict("dependents", "test");
    expect(harness.node(DisplayPrices, args).read()._tag).not.toBe("Ready");
    expect(harness.node(AccountPrices, { accountId: "a", quote: "USD", assets: ["BTC"] }).read()._tag).not.toBe("Ready");
  });

  it("re-reads an account's quotes when they expire while shown, and stops when no longer shown", async () => {
    const timers: { run: () => void; delay: number; cleared: boolean }[] = [];
    vi.stubGlobal("document", { visibilityState: "visible" });
    vi.stubGlobal("window", {
      setTimeout: (run: () => void, delay: number) => timers.push({ run, delay, cleared: false }),
      clearTimeout: (id: number) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
    });
    const path = pricePath("a", "USD", ["BTC"]);
    let rate = "1";
    const api = createWalletClientStub({ [`GET ${path}`]: (call: ClientCall) => quote(rate, Date.now() + 30_000)(call) });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const handle = harness.node(AccountPrices, { accountId: "a", quote: "USD", assets: ["BTC"] });
    await handle.ensureReady();
    const lease = await handle.acquireLiveLease("manual", "test");
    expect(lease._tag).toBe("Held");
    expect(timers).toHaveLength(1);
    expect(timers[0].delay).toBeGreaterThan(29_000);
    storage.clear();
    rate = "2";
    timers[0].run();
    await harness.waitForNodeRead(handle, (read) => read._tag === "Ready" && read.node.price("BTC")?.price === "2");
    if (lease._tag === "Held") await lease.lease.dispose();
    expect(timers.at(-1)?.cleared).toBe(true);
  });
});

describe("market chart", () => {
  it("asks for a line by period and candles by interval, refreshing short ranges every minute", () => {
    expect(chartPath({ asset: "USDC", quote: "USD", mode: "line", interval: "7d" }))
      .toBe("/wallet/rates/chart?type=line&asset=USDC&quote=USD&period=7d");
    expect(chartPath({ asset: "BTC", quote: "EUR", mode: "candle", interval: "1h" }))
      .toBe("/wallet/rates/chart?type=candle&asset=BTC&quote=EUR&tick=1h");
    expect([["line", "1h"], ["line", "24h"], ["line", "7d"], ["candle", "15m"], ["candle", "4h"], ["candle", "1d"]]
      .map(([mode, interval]) => chartRefreshMs({ mode: mode as "line" | "candle", interval })))
      .toEqual([60_000, 60_000, 300_000, 60_000, 300_000, 300_000]);
  });

  it("reads a chart per selection, reloads it in place and surfaces a failed read", async () => {
    let price = 1;
    const line = (call: ClientCall) => {
      const query = new URL(call.path, "https://wallet.test").searchParams;
      return { type: "line", asset: query.get("asset"), quote: query.get("quote"), period: query.get("period"),
        points: [{ time: 1, price }, { time: 2, price: price + 1 }] };
    };
    const api = createWalletClientStub({
      "GET /wallet/rates/chart?type=line&asset=USDC&quote=USD&period=7d": line,
      "GET /wallet/rates/chart?type=line&asset=USDC&quote=USD&period=24h": () => { throw new RequestError(503, "service_unavailable"); },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const week = await harness.startNode(MarketChart, { asset: "USDC", quote: "USD", mode: "line", interval: "7d" });
    price = 5;
    await week.actions.reload();
    expect(week.result.type === "line" && week.result.points[0].price).toBe(5);
    const day = harness.node(MarketChart, { asset: "USDC", quote: "USD", mode: "line", interval: "24h" });
    await day.ensureReady().catch(() => undefined);
    expect(sourceError(harness.readError(day).error)).toMatchObject({ status: 503 });
    expect(api.calls.map(({ path }) => path)).toEqual([
      "/wallet/rates/chart?type=line&asset=USDC&quote=USD&period=7d",
      "/wallet/rates/chart?type=line&asset=USDC&quote=USD&period=7d",
      "/wallet/rates/chart?type=line&asset=USDC&quote=USD&period=24h",
    ]);
  });

  it("re-reads on its interval while shown and stops the interval afterwards", async () => {
    const intervals: { run: () => void; every: number }[] = [];
    const cleared: number[] = [];
    vi.stubGlobal("window", {
      setInterval: (run: () => void, every: number) => intervals.push({ run, every }),
      clearInterval: (id: number) => void cleared.push(id),
    });
    const api = createWalletClientStub({
      "GET /wallet/rates/chart?type=candle&asset=BTC&quote=USD&tick=5m": { type: "candle", asset: "BTC", quote: "USD", tick: "5m", candles: [] },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const handle = harness.node(MarketChart, { asset: "BTC", quote: "USD", mode: "candle", interval: "5m" });
    await handle.ensureReady();
    const lease = await handle.acquireLiveLease("manual", "test");
    expect(intervals.map(({ every }) => every)).toEqual([60_000]);
    intervals[0].run();
    await harness.waitForIdle();
    expect(api.calls).toHaveLength(2);
    if (lease._tag === "Held") await lease.lease.dispose();
    expect(cleared).toEqual([1]);
  });
});
