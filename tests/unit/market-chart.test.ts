import { describe, expect, it, vi } from "vitest";
import { marketChart, normalizeCandles, normalizeChart } from "../../backend/market-chart";

describe("market chart", () => {
  it("normalizes upstream points: numeric strings, ask/bid fallback, order and duplicates", () => {
    expect(normalizeChart([
      { date: "2026-11-19T10:00:00.000Z", rate: "101.5" },
      { date: "2026-11-19T09:00:00.000Z", ask: 102, bid: 98 },
      { date: "2026-11-19T10:00:00.000Z", rate: 999 },
      { date: "not a date", rate: 1 },
      { date: "2026-11-19T11:00:00.000Z", rate: 0 },
    ])).toEqual([
      { time: Date.parse("2026-11-19T09:00:00.000Z"), price: 100 },
      { time: Date.parse("2026-11-19T10:00:00.000Z"), price: 101.5 },
    ]);
  });

  it("requests lowercase tickers for the period, caches, and rejects bad input", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([{ date: "2026-11-19T10:00:00.000Z", rate: 5 }])));
    const read = marketChart("https://charts.example.test", fetcher as unknown as typeof fetch);
    const chart = await read({ asset: "BTC", quote: "EUR", period: "7d" });
    expect(chart.type === "line" && chart.points).toHaveLength(1);
    await read({ asset: "BTC", quote: "EUR", period: "7d" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = new URL(String((fetcher.mock.calls[0] as unknown[])[0]));
    expect(url.origin + url.pathname).toBe("https://charts.example.test/api/v3/rates/chart");
    expect(url.searchParams.get("fromTicker")).toBe("btc");
    expect(url.searchParams.get("toTicker")).toBe("eur");
    const span = Date.parse(url.searchParams.get("toDate")!) - Date.parse(url.searchParams.get("fromDate")!);
    expect(span).toBe(7 * 24 * 60 * 60_000);
    await expect(read({ asset: "btc", quote: "EUR", period: "7d" })).rejects.toThrow();
    await expect(read({ asset: "BTC", quote: "GBP", period: "7d" })).rejects.toThrow();
    await expect(read({ asset: "BTC", quote: "EUR", period: "5y" })).rejects.toThrow();
  });

  it("reports an upstream failure as unavailable and does not cache it", async () => {
    const fetcher = vi.fn(async () => new Response("nope", { status: 502 }));
    const read = marketChart("https://charts.example.test", fetcher as unknown as typeof fetch);
    await expect(read({ asset: "ETH", quote: "USD", period: "24h" })).rejects.toMatchObject({ code: "chart_unavailable" });
    await expect(read({ asset: "ETH", quote: "USD", period: "24h" })).rejects.toMatchObject({ code: "chart_unavailable" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("keeps consistent candles and requests them by interval", async () => {
    expect(normalizeCandles([
      { date: "2026-11-19T10:00:00.000Z", open: "10", close: 12, high: 13, low: 9 },
      { date: "2026-11-19T09:00:00.000Z", open: 8, close: 10, high: 11, low: 7 },
      { date: "2026-11-19T11:00:00.000Z", open: 12, close: 14, high: 13, low: 11 },
    ])).toEqual([
      { time: Date.parse("2026-11-19T09:00:00.000Z"), open: 8, high: 11, low: 7, close: 10 },
      { time: Date.parse("2026-11-19T10:00:00.000Z"), open: 10, high: 13, low: 9, close: 12 },
    ]);
    const fetcher = vi.fn(async () => new Response(JSON.stringify([
      { date: "2026-11-19T10:00:00.000Z", open: 1, close: 2, high: 3, low: 1 },
    ])));
    const read = marketChart("https://charts.example.test", fetcher as unknown as typeof fetch);
    const chart = await read({ type: "candle", asset: "ETH", quote: "USD", tick: "15m" });
    expect(chart.type === "candle" && chart.candles).toHaveLength(1);
    const url = new URL(String((fetcher.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get("type")).toBe("candle");
    expect(url.searchParams.get("tick")).toBe("15m");
    expect(url.searchParams.has("fromDate")).toBe(false);
    await expect(read({ type: "candle", asset: "ETH", quote: "USD", tick: "2h" })).rejects.toThrow();
  });
});
