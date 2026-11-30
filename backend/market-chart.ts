import { z } from "zod";
import { ApiError } from "./errors.js";
import * as w from "./wallet-schemas.js";

/**
 * Indicative market price history for asset pages. The B2B2X API prices only the current moment
 * (`/prices/assets`), so the chart reads the public YouHodler rates chart, which needs no
 * authorization. The BFF validates every parameter, caches briefly and returns a minimal shape;
 * the browser never calls the upstream directly.
 *
 * Two shapes: a line over a period (1h … 1y), or candles at a fixed interval (1m … 1d).
 */
export const chartPeriods = {
  "1h": 60 * 60_000,
  "24h": 24 * 60 * 60_000,
  "7d": 7 * 24 * 60 * 60_000,
  "30d": 30 * 24 * 60 * 60_000,
  "90d": 90 * 24 * 60 * 60_000,
  "1y": 365 * 24 * 60 * 60_000,
} as const;
export const candleTicks = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
export type ChartPeriod = keyof typeof chartPeriods;
export type CandleTick = (typeof candleTicks)[number];

export const chartQuery = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("line"),
    asset: w.asset,
    quote: w.displayCurrency,
    period: z.enum(Object.keys(chartPeriods) as [ChartPeriod, ...ChartPeriod[]]),
  }),
  z.object({
    type: z.literal("candle"),
    asset: w.asset,
    quote: w.displayCurrency,
    tick: z.enum(candleTicks),
  }),
]);
// Older clients send no type: they always meant a line.
const withType = (input: unknown) =>
  input && typeof input === "object" && !("type" in input) ? { ...input, type: "line" } : input;

const numeric = z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?(e[-+]?\d+)?$/i).transform(Number)]);
const linePoint = z.object({ date: z.string(), rate: numeric.optional(), ask: numeric.optional(), bid: numeric.optional() });
const candlePoint = z.object({ date: z.string(), open: numeric, close: numeric, high: numeric, low: numeric });

export type ChartPoint = { time: number; price: number };
export type Candle = { time: number; open: number; high: number; low: number; close: number };
export type Chart =
  | { type: "line"; asset: string; quote: string; period: ChartPeriod; points: ChartPoint[] }
  | { type: "candle"; asset: string; quote: string; tick: CandleTick; candles: Candle[] };

const ordered = <T extends { time: number }>(rows: T[]) => {
  rows.sort((a, b) => a.time - b.time);
  return rows.filter((row, index) => index === 0 || row.time !== rows[index - 1].time);
};

/** Keeps finite, positive, time-ordered points; a missing mid rate falls back to the ask/bid mean. */
export function normalizeChart(raw: unknown): ChartPoint[] {
  const points: ChartPoint[] = [];
  for (const row of z.array(linePoint).max(2000).parse(raw)) {
    const time = Date.parse(row.date);
    const price = row.rate ?? (row.ask !== undefined && row.bid !== undefined ? (row.ask + row.bid) / 2 : undefined);
    if (!Number.isFinite(time) || price === undefined || !Number.isFinite(price) || price <= 0) continue;
    points.push({ time, price });
  }
  return ordered(points);
}

/** Keeps candles whose prices are finite, positive and consistent (low ≤ open/close ≤ high). */
export function normalizeCandles(raw: unknown): Candle[] {
  const candles: Candle[] = [];
  for (const row of z.array(candlePoint).max(2000).parse(raw)) {
    const time = Date.parse(row.date);
    const { open, close, high, low } = row;
    const values = [open, close, high, low];
    if (!Number.isFinite(time) || values.some((value) => !Number.isFinite(value) || value <= 0)) continue;
    if (low > Math.min(open, close) || high < Math.max(open, close)) continue;
    candles.push({ time, open, high, low, close });
  }
  return ordered(candles);
}

const cacheLifetime = 60_000;

export function marketChart(baseUrl = process.env.MARKET_CHART_BASE_URL || "https://app.youhodler.com",
  fetcher: typeof fetch = fetch) {
  const cache = new Map<string, { expiresAt: number; result: Promise<Chart> }>();
  return async function read(input: unknown): Promise<Chart> {
    const query = chartQuery.parse(withType(input));
    const key = JSON.stringify(query);
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.expiresAt > now) return hit.result;
    for (const [entry, value] of cache) if (value.expiresAt <= now) cache.delete(entry);
    const url = new URL("/api/v3/rates/chart", baseUrl);
    const common = {
      fromTicker: query.asset.toLowerCase(),
      toTicker: query.quote.toLowerCase(),
      mode: "mid",
      toDate: new Date(now).toISOString(),
    };
    url.search = new URLSearchParams(query.type === "line"
      ? { type: "line", ...common, points: "120", fromDate: new Date(now - chartPeriods[query.period]).toISOString() }
      : { type: "candle", ...common, tick: query.tick, points: "90" }).toString();
    const result = (async (): Promise<Chart> => {
      const failure = () => new ApiError(503, "chart_unavailable", "Price chart unavailable");
      const response = await fetcher(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } })
        .catch(() => { throw failure(); });
      if (!response.ok) throw failure();
      const body: unknown = await response.json().catch(() => { throw failure(); });
      try {
        return query.type === "line"
          ? { type: "line", asset: query.asset, quote: query.quote, period: query.period, points: normalizeChart(body) }
          : { type: "candle", asset: query.asset, quote: query.quote, tick: query.tick, candles: normalizeCandles(body) };
      } catch {
        throw failure();
      }
    })();
    const entry = { expiresAt: now + cacheLifetime, result };
    cache.set(key, entry);
    result.catch(() => { if (cache.get(key) === entry) cache.delete(key); });
    return result;
  };
}
