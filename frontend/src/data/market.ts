import * as Frond from "@frondruntime/core";
import { ignoreGraphFailure } from "../reporting";
import { readSnapshot, writeSnapshot, type DisplayCurrency, type Price, type PriceResponse } from "./priceSnapshots";
import { SessionNode } from "./session";
import { WalletApi, type WalletClient } from "./transport";

export type { DisplayCurrency, Price } from "./priceSnapshots";

// Market data: indicative prices that value balances, and price history for the asset chart.
// Every node depends on the session, so a new sign-in generation evicts it (see SessionBoundary).
const sessionDeps = () => ({
  api: Frond.dep(WalletApi, Frond.Args.none),
  session: Frond.dep(SessionNode, Frond.Args.none),
});
type SessionDeps = {
  readonly api: Frond.Dep<typeof WalletApi>;
  readonly session: Frond.Dep<typeof SessionNode>;
};

/** Account ID → asset → indicative price in the display currency. */
export type Prices = Map<string, Map<string, Price>>;

/** At most this many assets per price request. */
export const priceChunkSize = 50;
/** How long a quote stays valid when the service does not say. */
const quoteLifetimeMs = 5 * 60_000;
/** When an unavailable quote is asked for again. */
const unavailableRetryMs = 60_000;

export const pricePath = (accountId: string, quote: DisplayCurrency, assets: readonly string[]) =>
  `/wallet/accounts/${encodeURIComponent(accountId)}/prices?${new URLSearchParams({ quote_asset: quote, assets: assets.join(",") })}`;

type AccountPricesArgs = {
  readonly accountId: string;
  readonly quote: DisplayCurrency;
  /** Sorted, distinct, without the quote currency itself. */
  readonly assets: string[];
};
type AccountPricesState = {
  /** Asset → price; an asset without a quote is missing. */
  readonly prices: Readonly<Record<string, Price>>;
  /** When the earliest quote expires, or when an unavailable one is asked for again. */
  readonly refreshAt: number;
};

/**
 * Probe extraction: the quotes for one account, shared by acquire and reload. A stored quote is
 * reused until it expires, so switching pages or reloading never changes a valuation by itself.
 * Failure policy: prices only value balances, so a failed request leaves its assets unpriced
 * ("Price unavailable") and is asked for again sooner, instead of failing every valuation.
 */
async function readPrices(
  client: WalletClient, principalId: string | undefined, { accountId, quote, assets }: AccountPricesArgs, signal: AbortSignal,
): Promise<AccountPricesState> {
  const chunks: string[][] = [];
  for (let first = 0; first < assets.length; first += priceChunkSize) chunks.push(assets.slice(first, first + priceChunkSize));
  const prices: Record<string, Price> = {};
  let refreshAt = Infinity;
  await Promise.all(chunks.map(async (chunk) => {
    const path = pricePath(accountId, quote, chunk);
    const key = `projectspodone.quote.${principalId ?? "wallet"}.${path}`;
    try {
      let snapshot = readSnapshot(key);
      if (snapshot?.data.quote_asset !== quote) {
        const data = await client.get<PriceResponse>(path, signal);
        if (data.quote_asset !== quote || !Array.isArray(data.prices)) throw new Error("Invalid display prices");
        snapshot = { expiresAt: data.expires_at ?? Date.now() + quoteLifetimeMs, data };
        writeSnapshot(key, snapshot);
      }
      refreshAt = Math.min(refreshAt, snapshot.expiresAt);
      for (const row of snapshot.data.prices) prices[row.asset] = row;
    } catch (error) {
      // Cancellation stays cancellation; only a failed request becomes an unpriced chunk.
      if (signal.aborted) throw error;
      refreshAt = Math.min(refreshAt, Date.now() + unavailableRetryMs);
    }
  }));
  return { prices, refreshAt: Number.isFinite(refreshAt) ? refreshAt : Date.now() + quoteLifetimeMs };
}

type AccountPricesSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AccountPricesArgs;
  readonly key: Frond.Key.Structure<AccountPricesArgs>;
  readonly deps: SessionDeps;
  readonly result: AccountPricesState;
  readonly actions: { readonly reload: Frond.ActionContract<void, void> };
}>;

/**
 * Leaf (sessionStorage quotes, through priceSnapshots): indicative prices of one account's assets.
 * Shared by every view that values that account, and re-read when its quotes expire while shown.
 */
export class AccountPrices extends Frond.NodeBase<AccountPricesSpec> {
  static readonly spec = Frond.resourceSpec.async<AccountPricesSpec>({
    tag: Frond.tag("wallet/account-prices"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, quote: args.quote, assets: args.assets }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      readPrices(ctx.deps.api.result.client, ctx.deps.session.result.session?.principal?.id, ctx.args, ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await readPrices(ctx.deps.api.result.client, ctx.deps.session.result.session?.principal?.id, ctx.args, ctx.signal));
    }),
    actions: {
      reload: Frond.Driver.Action(async (ctx) => {
        ctx.setResult(await readPrices(ctx.deps.api.result.client, ctx.deps.session.result.session?.principal?.id, ctx.args, ctx.signal));
      }, { admission: "join" }),
    },
    // A wall-clock timer while some view shows these prices: re-read when the quotes expire.
    // Hidden pages wait and check again a minute later.
    live: Frond.Driver.Live({
      start: (ctx) => {
        const timer = { id: 0, stopped: false };
        const schedule = (delay: number) => {
          if (!timer.stopped) timer.id = window.setTimeout(tick, Math.max(500, delay));
        };
        const tick = () => {
          if (timer.stopped) return;
          if (document.visibilityState !== "visible") return schedule(unavailableRetryMs);
          // A failed reload keeps the current quotes; the next tick asks again.
          void ctx.node.actions.reload().catch(ignoreGraphFailure)
            .finally(() => {
              if (!timer.stopped) schedule(ctx.node.result.refreshAt - Date.now());
            });
        };
        schedule(ctx.node.result.refreshAt - Date.now());
        return timer;
      },
      // The resource does not depend on who observes it: a new reader keeps it running.
      update: () => undefined,
      stop: (_ctx, timer: { id: number; stopped: boolean }) => {
        timer.stopped = true;
        window.clearTimeout(timer.id);
      },
    }),
  });

  price(asset: string): Price | undefined {
    return this.result.prices[asset];
  }
}

type DisplayPricesArgs = {
  readonly quote: DisplayCurrency;
  /** One entry per account with something to price, as `displayPriceArgs` builds it. */
  readonly accounts: { readonly accountId: string; readonly assets: string[] }[];
};
type DisplayPricesSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: DisplayPricesArgs;
  readonly key: Frond.Key.Structure<DisplayPricesArgs>;
  readonly deps: { readonly [accountId: string]: Frond.Dep<typeof AccountPrices> };
  readonly result: Record<string, never>;
}>;

/** The price request plan for a view: accounts in ID order, each with its sorted, distinct assets. */
export function displayPriceArgs(accounts: readonly { id: string; assets: readonly string[] }[], quote: DisplayCurrency): DisplayPricesArgs {
  return {
    quote,
    accounts: [...accounts].sort((a, b) => a.id.localeCompare(b.id)).flatMap(({ id, assets }) => {
      const needed = [...new Set(assets)].filter((asset) => asset !== quote).sort();
      return needed.length ? [{ accountId: id, assets: needed }] : [];
    }),
  };
}

/**
 * Facade: the prices one view needs across several accounts, ready once every account's quotes
 * have settled. It owns no data; `prices` reads the shared per-account nodes when rendered.
 */
export class DisplayPrices extends Frond.NodeBase<DisplayPricesSpec> {
  static readonly spec = Frond.facadeSpec.async<DisplayPricesSpec>({
    tag: Frond.tag("wallet/display-prices"),
    key: (args) => Frond.Key.structure({ quote: args.quote, accounts: args.accounts }),
    dependencies: Frond.dependencies((args: DisplayPricesArgs) => Object.fromEntries(args.accounts.map(({ accountId, assets }) =>
      [accountId, Frond.dep(AccountPrices, { accountId, quote: args.quote, assets })]))),
    acquire: Frond.Driver.Acquire(async () => ({})),
  });

  get prices(): Prices {
    return new Map(this.args.accounts.map(({ accountId }) =>
      [accountId, new Map(Object.entries(this.deps[accountId].result.prices))]));
  }
}

export type ChartMode = "line" | "candle";
export type ChartPeriod = "1h" | "24h" | "7d" | "30d" | "90d" | "1y";
export type ChartTick = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
export type ChartPoint = { time: number; price: number };
export type ChartCandle = { time: number; open: number; high: number; low: number; close: number };
export type Chart =
  | { type: "line"; asset: string; quote: string; period: ChartPeriod; points: ChartPoint[] }
  | { type: "candle"; asset: string; quote: string; tick: ChartTick; candles: ChartCandle[] };

type ChartArgs = {
  readonly asset: string;
  readonly quote: string;
  readonly mode: ChartMode;
  /** The line period, or the candle interval. */
  readonly interval: string;
};

export const chartPath = ({ asset, quote, mode, interval }: ChartArgs) => `/wallet/rates/chart?${new URLSearchParams(mode === "line"
  ? { type: "line", asset, quote, period: interval }
  : { type: "candle", asset, quote, tick: interval })}`;

/** Short ranges move quickly; they are re-read every minute, longer ones every five. */
export const chartRefreshMs = ({ mode, interval }: Pick<ChartArgs, "mode" | "interval">) =>
  (mode === "candle" ? interval !== "4h" && interval !== "1d" : interval === "1h" || interval === "24h") ? 60_000 : 300_000;

type ChartSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: ChartArgs;
  readonly key: Frond.Key.Structure<ChartArgs>;
  readonly deps: SessionDeps;
  readonly result: Chart;
  readonly actions: { readonly reload: Frond.ActionContract<void, void> };
}>;

/** Indicative market price history for one asset and selection, re-read while the chart is shown. */
export class MarketChart extends Frond.NodeBase<ChartSpec> {
  static readonly spec = Frond.resourceSpec.async<ChartSpec>({
    tag: Frond.tag("wallet/market-chart"),
    key: (args) => Frond.Key.structure({ asset: args.asset, quote: args.quote, mode: args.mode, interval: args.interval }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ctx.deps.api.result.client.get<Chart>(chartPath(ctx.args), ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.get<Chart>(chartPath(ctx.args), ctx.signal));
    }),
    actions: {
      reload: Frond.Driver.Action(async (ctx) => {
        ctx.setResult(await ctx.deps.api.result.client.get<Chart>(chartPath(ctx.args), ctx.signal));
      }, { admission: "join" }),
    },
    // A wall-clock tick while the chart is shown; a failed re-read keeps the chart on screen.
    live: Frond.Driver.Live({
      start: (ctx) => window.setInterval(() => void ctx.node.actions.reload().catch(ignoreGraphFailure), chartRefreshMs(ctx.node.args)),
      // The resource does not depend on who observes it: a new reader keeps it running.
      update: () => undefined,
      stop: (_ctx, timer: number) => window.clearInterval(timer),
    }),
  });
}
