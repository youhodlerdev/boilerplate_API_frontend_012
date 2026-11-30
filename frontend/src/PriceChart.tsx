import * as FrondReact from "@frondruntime/react";
import { observer } from "mobx-react-lite";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChartCandlestick, ChartSpline, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { reread } from "./data/controls";
import { MarketChart, type ChartCandle as Candle, type ChartMode as Mode, type ChartPeriod as Period, type ChartTick as Tick } from "./data/market";
import "./price-chart.css";
import { Button } from "./ui/button";
import { Panel } from "./ui/panel";

const periods: { id: Period; label: string; caption: string }[] = [
  { id: "1h", label: "1H", caption: "Past hour" },
  { id: "24h", label: "24H", caption: "Past 24 hours" },
  { id: "7d", label: "7D", caption: "Past week" },
  { id: "30d", label: "30D", caption: "Past month" },
  { id: "90d", label: "90D", caption: "Past 3 months" },
  { id: "1y", label: "1Y", caption: "Past year" },
];
const ticks: { id: Tick; label: string; caption: string }[] = [
  { id: "1m", label: "1m", caption: "1-minute candles" },
  { id: "5m", label: "5m", caption: "5-minute candles" },
  { id: "15m", label: "15m", caption: "15-minute candles" },
  { id: "1h", label: "1H", caption: "Hourly candles" },
  { id: "4h", label: "4H", caption: "4-hour candles" },
  { id: "1d", label: "1D", caption: "Daily candles" },
];
const padTop = 16;
const padBottom = 10;

/** Prices keep enough precision for small-value assets: 2 decimals above 1, up to 6 significant below. */
export function formatPrice(value: number, currency: string, locale: string) {
  const small = Math.abs(value) < 1;
  return new Intl.NumberFormat(locale, {
    style: "currency", currency,
    ...(small ? { maximumSignificantDigits: 6 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  }).format(value);
}

/** One row per x position: what the cursor reads and what the scale spans. */
type Row = { time: number; value: number; low: number; high: number; candle?: Candle };

/**
 * Indicative market price history: a line over a period, or candles at an interval, with a
 * hover/keyboard cursor. The header shows the account's current price from B2B2X; hovering shows
 * the price at that moment instead.
 */
export const PriceChart = observer(function PriceChart({ asset, currency, currentPrice }: {
  asset: string;
  currency: string;
  /** The account-scoped indicative price from B2B2X, shown when the cursor is not on the chart. */
  currentPrice: number | null;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const [mode, setMode] = useState<Mode>("line");
  const [period, setPeriod] = useState<Period>("7d");
  const [tick, setTick] = useState<Tick>("1h");
  const [cursor, setCursor] = useState<number | null>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const frame = useRef<HTMLDivElement>(null);
  const gradientId = useId();
  const captionId = useId();

  const scope = mode === "line" ? period : tick;
  const selection = { asset, quote: currency, mode, interval: scope };
  // useNodeRead: the chart keeps its header, controls and account price on screen while a period
  // loads or fails; the frame shows the skeleton or the error with Try again in place.
  const chart = FrondReact.useNodeRead(MarketChart, selection);
  const controls = FrondReact.useNodeControls(MarketChart, selection);
  // Read through the node so the chart's periodic refresh runs while it is shown.
  const current = chart._tag === "Ready" ? chart.node.result : null;
  const error = chart._tag === "Error";
  // A new selection starts without a cursor; the previous chart is never shown under a new label.
  function select(next: () => void) {
    setCursor(null);
    next();
  }

  // Layout measurement only: the SVG is drawn at the frame's size.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({
      width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height),
    }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const rows: Row[] = useMemo(() => !current ? [] : current.type === "line"
    ? current.points.map(({ time, price }) => ({ time, value: price, low: price, high: price }))
    : current.candles.map((candle) => ({ time: candle.time, value: candle.close, low: candle.low, high: candle.high, candle })),
  [current]);

  const geometry = useMemo(() => {
    if (rows.length < 2 || width <= 0 || height <= 0) return null;
    const low = Math.min(...rows.map((row) => row.low));
    const high = Math.max(...rows.map((row) => row.high));
    const span = high - low || high * 0.01 || 1;
    const y = (price: number) => padTop + (1 - (price - low) / span) * (height - padTop - padBottom);
    // Candles sit in equal slots; a line follows real time.
    const slot = width / rows.length;
    const start = rows[0].time;
    const range = rows[rows.length - 1].time - start || 1;
    const x = (row: Row, index: number) => mode === "candle" ? slot * (index + 0.5) : ((row.time - start) / range) * width;
    const coords = rows.map((row, index) => [x(row, index), y(row.value)] as const);
    const line = coords.map(([px, py], index) => `${index ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
    const area = `${line}L${width},${height}L0,${height}Z`;
    const body = Math.max(1, Math.min(14, slot * 0.62));
    const candles = rows.flatMap((row, index) => row.candle ? [{
      x: coords[index][0], up: row.candle.close >= row.candle.open,
      top: y(Math.max(row.candle.open, row.candle.close)), bottom: y(Math.min(row.candle.open, row.candle.close)),
      high: y(row.candle.high), low: y(row.candle.low),
    }] : []);
    const opening = rows[0].candle?.open ?? rows[0].value;
    return { low, high, coords, line, area, baseline: y(opening), body, candles };
  }, [rows, width, height, mode]);

  const first = rows[0] ? rows[0].candle?.open ?? rows[0].value : undefined;
  const last = rows[rows.length - 1]?.value;
  const hovered = cursor !== null ? rows[cursor] : undefined;
  const shown = hovered?.value ?? currentPrice ?? last ?? null;
  const reference = hovered?.value ?? last;
  const delta = first !== undefined && reference !== undefined ? reference - first : null;
  const percent = delta !== null && first ? (delta / first) * 100 : null;
  const direction = delta === null || Math.abs(delta) < Number.EPSILON ? "flat" : delta > 0 ? "up" : "down";
  const caption = mode === "line" ? periods.find(({ id }) => id === period)!.caption : ticks.find(({ id }) => id === tick)!.caption;
  const fine = mode === "line" ? period === "1h" || period === "24h" : tick === "1m" || tick === "5m" || tick === "15m";
  const pointDate = (time: number) => new Intl.DateTimeFormat(locale, fine
    ? { hour: "2-digit", minute: "2-digit" }
    : (mode === "line" ? period === "7d" : tick !== "1d") ? { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }
      : { year: mode === "line" && period === "1y" ? "numeric" : undefined, month: "short", day: "numeric" }).format(time);

  function moveTo(clientX: number) {
    if (!geometry || !frame.current) return;
    const x = clientX - frame.current.getBoundingClientRect().left;
    let best = 0;
    for (let index = 1; index < geometry.coords.length; index++)
      if (Math.abs(geometry.coords[index][0] - x) < Math.abs(geometry.coords[best][0] - x)) best = index;
    setCursor(best);
  }
  function onKey(event: KeyboardEvent) {
    if (!rows.length) return;
    const step = event.shiftKey ? 10 : 1;
    if (event.key === "ArrowLeft") setCursor((value) => Math.max(0, (value ?? rows.length) - step));
    else if (event.key === "ArrowRight") setCursor((value) => Math.min(rows.length - 1, (value ?? rows.length - 2) + step));
    else if (event.key === "Home") setCursor(0);
    else if (event.key === "End") setCursor(rows.length - 1);
    else if (event.key === "Escape") setCursor(null);
    else return;
    event.preventDefault();
  }

  const money = (value: number) => formatPrice(value, currency, locale);
  const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${money(Math.abs(value))}`;
  const cursorPoint = cursor !== null && geometry ? geometry.coords[cursor] : null;
  const summary = first !== undefined && last !== undefined
    ? t("{{asset}} price chart, {{period}}: from {{from}} to {{to}}", {
      asset, period: t(caption).toLocaleLowerCase(locale), from: money(first), to: money(last),
    })
    : t("{{asset}} price chart", { asset });
  // Candles always show OHLC (the hovered or latest candle); a line keeps the row's space empty,
  // so the chart never moves when hovering or switching modes.
  const ohlc = hovered?.candle ?? rows[rows.length - 1]?.candle;

  return (
    <Panel asChild className="price-chart"><section aria-labelledby={`${captionId}-title`}>
      <div className="price-chart-head">
        <div className="price-chart-quote">
          <h2 id={`${captionId}-title`}>{t("{{asset}} price", { asset })}</h2>
          <strong className="price-chart-value" aria-live="polite">{shown !== null ? money(shown) : "—"}</strong>
          <p className={`price-chart-change ${direction}`} id={captionId}>
            {delta !== null && percent !== null ? (
              <>
                {direction === "down" ? <TrendingDown size={15} aria-hidden="true" /> : <TrendingUp size={15} aria-hidden="true" />}
                <span>{signed(delta)} ({percent > 0 ? "+" : percent < 0 ? "−" : ""}{Math.abs(percent).toFixed(2)}%)</span>
                <span className="price-chart-when">{hovered ? pointDate(hovered.time) : t(caption)}</span>
              </>
            ) : <span className="price-chart-when">{t(caption)}</span>}
          </p>
          <dl className="price-chart-ohlc" hidden={!ohlc}>
            {([["O", ohlc?.open], ["H", ohlc?.high], ["L", ohlc?.low], ["C", ohlc?.close]] as const).map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value !== undefined ? money(value) : "—"}</dd></div>
            ))}
          </dl>
        </div>
        <div className="price-chart-controls">
          <div className="price-chart-modes" role="group" aria-label={t("Chart type")}>
            <button type="button" aria-pressed={mode === "line"} aria-label={t("Line")} data-tooltip={t("Line")}
              onClick={() => select(() => setMode("line"))}><ChartSpline size={16} aria-hidden="true" /></button>
            <button type="button" aria-pressed={mode === "candle"} aria-label={t("Candles")} data-tooltip={t("Candles")}
              onClick={() => select(() => setMode("candle"))}><ChartCandlestick size={16} aria-hidden="true" /></button>
          </div>
          <div className="price-chart-periods" role="group" aria-label={t(mode === "line" ? "Chart period" : "Candle interval")}>
            {(mode === "line" ? periods : ticks).map(({ id, label, caption: name }) => (
              <button key={id} type="button" aria-pressed={id === scope} aria-label={t(name)}
                onClick={() => select(() => mode === "line" ? setPeriod(id as Period) : setTick(id as Tick))}>{label}</button>
            ))}
          </div>
        </div>
      </div>

      <div className={`price-chart-frame ${direction}`} ref={frame} tabIndex={geometry ? 0 : -1}
        role="img" aria-label={summary} aria-describedby={captionId}
        onPointerMove={(event: PointerEvent) => moveTo(event.clientX)}
        onPointerDown={(event: PointerEvent) => moveTo(event.clientX)}
        onPointerLeave={() => setCursor(null)} onKeyDown={onKey} onBlur={() => setCursor(null)}>
        {geometry ? (
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            <line className="price-chart-baseline" x1="0" x2={width} y1={geometry.baseline} y2={geometry.baseline} />
            {mode === "line" ? (
              <>
                <defs>
                  <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" className="price-chart-fill-start" />
                    <stop offset="100%" className="price-chart-fill-end" />
                  </linearGradient>
                </defs>
                <path className="price-chart-area" d={geometry.area} fill={`url(#${gradientId})`} />
                <path className="price-chart-line" d={geometry.line} />
              </>
            ) : (
              <g className="price-chart-candles">
                {geometry.candles.map((candle, index) => (
                  <g key={index} className={candle.up ? "up" : "down"} opacity={cursor !== null && cursor !== index ? 0.55 : 1}>
                    <line x1={candle.x} x2={candle.x} y1={candle.high} y2={candle.low} />
                    <rect x={candle.x - geometry.body / 2} width={geometry.body}
                      y={candle.top} height={Math.max(1, candle.bottom - candle.top)} rx={Math.min(2, geometry.body / 4)} />
                  </g>
                ))}
              </g>
            )}
            {cursorPoint && (
              <>
                <line className="price-chart-cursor" x1={cursorPoint[0]} x2={cursorPoint[0]} y1="0" y2={height} />
                {mode === "line" && <circle className="price-chart-dot" cx={cursorPoint[0]} cy={cursorPoint[1]} r="5" />}
              </>
            )}
            {!cursorPoint && mode === "line" && (
              <circle className="price-chart-dot live" cx={geometry.coords[geometry.coords.length - 1][0]}
                cy={geometry.coords[geometry.coords.length - 1][1]} r="4" />
            )}
          </svg>
        ) : error ? (
          <div className="price-chart-state" role="alert">
            <p>{t("Price chart unavailable")}</p>
            <Button variant="text" type="button" onClick={() => void reread(controls)}>
              <RefreshCw size={15} aria-hidden="true" />{t("Try again")}
            </Button>
          </div>
        ) : current && rows.length < 2 ? (
          <div className="price-chart-state" role="status"><p>{t("No price history for this period.")}</p></div>
        ) : (
          <div className="price-chart-skeleton" role="status" aria-label={t("Loading data…")} />
        )}
      </div>

      {geometry && (
        <div className="price-chart-axis" aria-hidden="true">
          <span>{pointDate(rows[0].time)}</span>
          <span>{pointDate(rows[rows.length - 1].time)}</span>
        </div>
      )}
      <dl className="price-chart-stats">
        <div><dt>{t("Period low")}</dt><dd>{geometry ? money(geometry.low) : "—"}</dd></div>
        <div><dt>{t("Period high")}</dt><dd>{geometry ? money(geometry.high) : "—"}</dd></div>
        <div><dt>{t("Your price")}</dt><dd>{currentPrice !== null ? money(currentPrice) : "—"}</dd></div>
      </dl>
      <p className="price-chart-note">{t("Market rate for reference. Your conversion price is confirmed at preview.")}</p>
    </section></Panel>
  );
});
