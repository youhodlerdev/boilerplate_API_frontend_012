import { afterEach, describe, expect, it } from "vitest";
import * as Frond from "@frondruntime/core";
import * as FrondTest from "@frondruntime/core/testing";
import { RequestError, type Operation } from "../../frontend/src/api";
import { sourceError } from "../../frontend/src/data/DataBoundary";
import { AccountHistoryPage, CombinedHistory } from "../../frontend/src/data/history";
import { createWalletClientStub, signedInSessionOverride, type ClientRoute } from "../../frontend/src/data/testing";
import { emptyHistoryFilters } from "../../frontend/src/HistoryFilters";

const harnesses: FrondTest.FrondTestHarness[] = [];
afterEach(async () => {
  while (harnesses.length) await harnesses.pop()?.teardown();
});
function harnessWith(...specOverrides: Frond.Runtime.SpecOverride[]) {
  const harness = FrondTest.createFrondTestHarness({ specOverrides });
  harnesses.push(harness);
  return harness;
}

const operation = (day: number, currency = "EUR"): Operation => ({
  id: `op-${String(day).padStart(2, "0")}`,
  created_at: new Date(Date.UTC(2026, 0, day)).toISOString(),
  principal_amount: { currency, value: String(day) },
  status: "settled",
});
/** Every transaction type of `account` answers an empty page, except the routes given. */
const emptyTypes = (account: string, routes: Record<string, ClientRoute> = {}) => ({
  ...Object.fromEntries(["deposits", "withdrawals", "conversions", "internal-transfers"].map((family) =>
    [`GET /accounts/${account}/history?family=${family}`, { items: [], next_page_token: null }])),
  ...routes,
});
const getPaths = (calls: { method: string; path: string }[]) => calls.filter(({ method }) => method === "GET").map(({ path }) => path);

describe("account history page", () => {
  it("reads one page by account, type and cursor, and refreshes it", async () => {
    let status = "pending";
    const api = createWalletClientStub({
      "GET /accounts/a%2Fb/history?family=deposits": { items: [operation(2)], next_page_token: "older" },
      "GET /accounts/a%2Fb/history?family=deposits&page_token=older": () =>
        ({ items: [{ ...operation(1), status }], next_page_token: null }),
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const first = await harness.startNode(AccountHistoryPage, { accountId: "a/b", family: "deposits", cursor: null });
    expect(first.result.next_page_token).toBe("older");
    const handle = harness.node(AccountHistoryPage, { accountId: "a/b", family: "deposits", cursor: "older" });
    await handle.ensureReady();
    status = "settled";
    await handle.refresh();
    expect(harness.readReady(handle).result.items[0].status).toBe("settled");
    expect(getPaths(api.calls)).toEqual([
      "/accounts/a%2Fb/history?family=deposits",
      "/accounts/a%2Fb/history?family=deposits&page_token=older",
      "/accounts/a%2Fb/history?family=deposits&page_token=older",
    ]);
  });

  it("surfaces the API error behind a failed page", async () => {
    const api = createWalletClientStub({
      "GET /accounts/a/history?family=deposits": () => { throw new RequestError(403, "access_denied"); },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const handle = harness.node(AccountHistoryPage, { accountId: "a", family: "deposits", cursor: null });
    await handle.ensureReady().catch(() => undefined);
    expect(sourceError(harness.readError(handle).error)).toMatchObject({ status: 403, code: "access_denied" });
  });
});

describe("combined history", () => {
  it("merges accounts newest first, keeps one row per operation, and pages with each stream's cursor", async () => {
    const api = createWalletClientStub({
      "GET /accounts/main/history?family=deposits": {
        items: Array.from({ length: 20 }, (_, index) => operation(21 - index)), next_page_token: "older",
      },
      "GET /accounts/main/history?family=deposits&page_token=older": { items: [operation(1)], next_page_token: null },
      "GET /accounts/reserve/history?family=deposits": { items: [operation(22), operation(21)], next_page_token: null },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const args = { accountIds: ["main", "reserve"], family: "deposits", filters: null };
    const history = await harness.startNode(CombinedHistory, args);
    const first = history.page(0)!;
    expect(first.items).toHaveLength(20);
    expect(first.items.slice(0, 3).map(({ id, accountId }) => [id, accountId])).toEqual([
      ["op-22", "reserve"], ["op-21", "main"], ["op-20", "main"],
    ]);
    expect(first.items.filter(({ id }) => id === "op-21")).toHaveLength(1);
    expect(first.next_page_token).toBe("more");
    expect(history.page(1)).toBeUndefined();

    await history.actions.loadPage(1);
    expect(history.page(1)!.items.map(({ id }) => id)).toEqual(["op-02", "op-01"]);
    expect(history.page(1)!.next_page_token).toBeNull();
    // Earlier pages stay as read: paging back or asking again reads nothing.
    await history.actions.loadPage(0);
    await history.actions.loadPage(1);
    expect(getPaths(api.calls)).toEqual([
      "/accounts/main/history?family=deposits",
      "/accounts/reserve/history?family=deposits",
      "/accounts/main/history?family=deposits&page_token=older",
    ]);
  });

  it("reads every transaction type for all types and tags rows with the type they came from", async () => {
    const api = createWalletClientStub(emptyTypes("main", {
      "GET /accounts/main/history?family=withdrawals": { items: [operation(3)], next_page_token: null },
      "GET /accounts/main/history?family=conversions": { items: [operation(2)], next_page_token: null },
    }));
    const history = await harnessWith(api.override, signedInSessionOverride())
      .startNode(CombinedHistory, { accountIds: ["main"], family: "all", filters: null });
    expect(history.page(0)!.items.map(({ id, family }) => [id, family])).toEqual([
      ["op-03", "withdrawals"], ["op-02", "conversions"],
    ]);
    expect(history.page(0)!.next_page_token).toBeNull();
    expect(getPaths(api.calls)).toHaveLength(4);
  });

  it("with filters, stops after three reads of a stream and continues from its cursor on the next page", async () => {
    const tokens: string[] = [];
    const page = (token: string) => {
      tokens.push(token);
      const index = Number(token);
      return { items: [operation(10 - index, index === 4 ? "SOL" : "EUR")], next_page_token: index < 4 ? String(index + 1) : null };
    };
    const api = createWalletClientStub({
      "GET /accounts/main/history?family=deposits": () => page("1"),
      ...Object.fromEntries(["2", "3", "4"].map((token) =>
        [`GET /accounts/main/history?family=deposits&page_token=${token}`, () => page(token)])),
    });
    const filters = { ...emptyHistoryFilters, asset: "SOL" };
    const history = await harnessWith(api.override, signedInSessionOverride())
      .startNode(CombinedHistory, { accountIds: ["main"], family: "deposits", filters });
    expect(history.page(0)).toEqual({ items: [], next_page_token: "more" });
    expect(tokens).toEqual(["1", "2", "3"]);
    await history.actions.loadPage(1);
    expect(history.page(1)!.items.map(({ principal_amount }) => principal_amount.currency)).toEqual(["SOL"]);
    expect(tokens).toEqual(["1", "2", "3", "4"]);
  });

  it("starts over from the newest page on refresh", async () => {
    let newest = 2;
    const api = createWalletClientStub({
      "GET /accounts/main/history?family=deposits": () => ({ items: [operation(newest)], next_page_token: null }),
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const handle = harness.node(CombinedHistory, { accountIds: ["main"], family: "deposits", filters: null });
    await handle.ensureReady();
    newest = 3;
    await handle.refresh();
    const history = harness.readReady(handle).node;
    expect(history.page(0)!.items.map(({ id }) => id)).toEqual(["op-03"]);
    // The refreshed streams carry on: the next page is read from them, not from the old ones.
    await history.actions.loadPage(1);
    expect(history.page(1)).toBeUndefined();
  });

  it("fails a page whose stream repeats a cursor, keeping the pages already read", async () => {
    const api = createWalletClientStub({
      "GET /accounts/main/history?family=deposits": {
        items: Array.from({ length: 21 }, (_, index) => operation(25 - index)), next_page_token: "loop",
      },
      "GET /accounts/main/history?family=deposits&page_token=loop": { items: [operation(1)], next_page_token: "loop" },
    });
    const history = await harnessWith(api.override, signedInSessionOverride())
      .startNode(CombinedHistory, { accountIds: ["main"], family: "deposits", filters: null });
    await expect(history.actions.loadPage(1)).rejects.toBeDefined();
    expect(history.page(0)!.items).toHaveLength(20);
    expect(history.page(1)).toBeUndefined();
  });

  it("is empty without accounts and reads nothing", async () => {
    const api = createWalletClientStub();
    const history = await harnessWith(api.override, signedInSessionOverride())
      .startNode(CombinedHistory, { accountIds: [], family: "all", filters: null });
    expect(history.page(0)).toEqual({ items: [], next_page_token: null });
    expect(api.calls).toEqual([]);
  });
});
