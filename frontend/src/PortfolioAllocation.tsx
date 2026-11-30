import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ChartPie } from "lucide-react";
import { AssetIcon } from "./AssetIcon";
import { assetSections, type portfolioAssetSection } from "./assetCatalog";
import { balanceValue, formatValuation, type DisplayCurrency, type Prices, type ValuedBalance } from "./DisplayValuation";
import { Panel } from "./ui/panel";
import { exactAmount } from "./api";
import { decimalUnits } from "../../shared/validation";
import "./allocation.css";

const sectionColors = { crypto: "#356853", stablecoin: "#67aaa4", fiat: "#c39a55", other: "#8a799f" };
const assetColors = ["#406e59", "#518e89", "#c09358", "#8a799f", "#77945a", "#a3aca0"];
const assetLimit = 5;

/** The slice being explored: shown in place of the total in the value card next to the chart. */
export type AllocationFocus = {
  id: string;
  /** Kept after a click until cleared; otherwise a hover or focus preview. */
  pinned: boolean;
  clear: () => void;
  name: string;
  share: string;
  value: string;
  color: string;
  members: { asset: string; quantity: string; share: string; value: string }[];
};

export function PortfolioAllocation({ balances, currency, prices, loading, incomplete, sectionFor, onFocusChange }: {
  balances: ValuedBalance[];
  currency: DisplayCurrency;
  prices?: Prices;
  loading: boolean;
  incomplete: boolean;
  sectionFor: typeof portfolioAssetSection;
  /** Receives the hovered or focused slice, or null; the page shows it in its value card. */
  onFocusChange?: (focus: AllocationFocus | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const [byAsset, setByAsset] = useState(false);
  // One slice is highlighted at a time: hovering or focusing previews it, a click (Enter) keeps it selected.
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const leaving = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  const enter = (id: string) => { window.clearTimeout(leaving.current); setHovered(id); };
  // A short delay lets the pointer travel from a row or slice to its card without closing it.
  const leave = () => { window.clearTimeout(leaving.current); leaving.current = window.setTimeout(() => setHovered(null), 140); };
  const active = hovered ?? pinned;
  const toggle = (id: string) => setPinned((current) => current === id ? null : id);
  const clear = () => { setPinned(null); setHovered(null); };
  const values = new Map<string, bigint>();
  const quantities = new Map<string, bigint>();
  let missing = false;
  for (const row of balances) {
    const value = balanceValue(row, currency, prices);
    if (value === null) missing = true;
    else if (value > 0n) {
      values.set(row.balance.asset, (values.get(row.balance.asset) ?? 0n) + value);
      quantities.set(row.balance.asset, (quantities.get(row.balance.asset) ?? 0n) + (decimalUnits(row.balance.total) ?? 0n));
    }
  }
  const assets = [...values].sort(([a, av], [b, bv]) => av === bv ? a.localeCompare(b) : av > bv ? -1 : 1);
  const other = assets.slice(assetLimit).reduce((sum, [, value]) => sum + value, 0n);
  // Every row explains what it holds: a single asset, a category, or the assets beyond the top five.
  type Group = { id: string; name: string; value: bigint; color: string; asset?: string; members: [string, bigint][] };
  const groups: Group[] = byAsset ? [
    ...assets.slice(0, assetLimit).map(([asset, value], index): Group => ({
      id: asset, name: asset, value, asset, color: assetColors[index], members: [[asset, value]],
    })),
    ...(other ? [{ id: "more", name: t("Other holdings"), value: other, color: assetColors[assetLimit], members: assets.slice(assetLimit) }] : []),
  ] : assetSections.map(({ kind, label }) => {
    const members = assets.filter(([asset]) => sectionFor(asset) === kind);
    return { id: kind, name: t(label), color: sectionColors[kind], members,
      value: members.reduce((sum, [, value]) => sum + value, 0n) };
  }).filter(({ value }) => value > 0n);
  const total = groups.reduce((sum, group) => sum + group.value, 0n);
  const percent = new Intl.NumberFormat(i18n.language, { style: "percent", maximumFractionDigits: 2 });
  const share = (value: bigint) => Number(value * 1000000n / total) / 1000000;

  const formatShare = (value: bigint) => value * 10000n < total
    ? `<${percent.format(0.0001)}` : percent.format(share(value));
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const gap = groups.length > 1 ? 1.4 : 0;
  let cumulative = 0n;
  const segments = groups.map((group) => {
    const start = share(cumulative) * circumference;
    cumulative += group.value;
    const length = Math.max(0.6, share(cumulative) * circumference - start - gap);
    return { ...group, start, length };
  });
  const funded = !loading && total > 0n;
  const focused = groups.find(({ id }) => id === active);
  const highlight = (id: string) => active === id ? " is-active" : active ? " is-dim" : "";
  const quantity = (asset: string) => {
    const units = quantities.get(asset) ?? 0n;
    const scale = 10n ** 18n;
    const fraction = String(units % scale).padStart(18, "0").replace(/0+$/, "");
    return `${exactAmount(fraction ? `${units / scale}.${fraction}` : String(units / scale))} ${asset}`;
  };
  const focus: AllocationFocus | null = funded && focused ? {
    id: focused.id, pinned: pinned === focused.id, clear,
    name: focused.name, share: formatShare(focused.value), value: formatValuation(focused.value, currency), color: focused.color,
    members: focused.members.map(([code, amount]) => ({
      asset: code, quantity: quantity(code), share: formatShare(amount), value: formatValuation(amount, currency),
    })),
  } : null;
  // Report only real changes: the focus object is rebuilt on every render.
  const focusKey = focus ? JSON.stringify(focus) : "";
  const report = useRef(onFocusChange);
  report.current = onFocusChange;
  const latestFocus = useRef(focus);
  latestFocus.current = focus;
  useEffect(() => { report.current?.(latestFocus.current); }, [focusKey]);
  useEffect(() => () => report.current?.(null), []);

  return (
    <Panel asChild className="overview-breakdown [background:radial-gradient(ellipse_at_0_100%,#eaf6f4,transparent_64%),#fff]"><section aria-labelledby={titleId}>
      <div className="overview-breakdown-head">
        <h2 id={titleId}>{t("Portfolio allocation")}</h2>
        {funded && (
          <div className="overview-allocation-toggle" role="group" aria-label={t("Group portfolio by")}>
            <button type="button" aria-pressed={!byAsset} onClick={() => { setByAsset(false); clear(); }}>{t("By category")}</button>
            <button type="button" aria-pressed={byAsset} onClick={() => { setByAsset(true); clear(); }}>{t("By asset")}</button>
          </div>
        )}
      </div>
      <div className="allocation-layout">
        <div className={`allocation-ring${funded ? " is-funded" : ""}`} aria-hidden="true">
          <svg viewBox="0 0 120 120" onPointerLeave={leave}>
            <circle className="allocation-track" cx="60" cy="60" r={radius} />
            {funded && segments.map(({ id, color, start, length }) => (
              <circle key={id} className={`allocation-segment${highlight(id)}`} cx="60" cy="60" r={radius} stroke={color}
                strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-start} transform="rotate(-90 60 60)"
                onPointerEnter={() => enter(id)} onClick={() => toggle(id)} />
            ))}
          </svg>
          <div className="allocation-center">
            {/* Only short text fits the centre: the name and share. Amounts live in the card. */}
            {funded && focused ? (
              <>
                <span>{focused.name}</span>
                <strong>{formatShare(focused.value)}</strong>
              </>
            ) : <ChartPie size={23} strokeWidth={1.5} />}
          </div>
        </div>
        {funded ? (
          <dl className="overview-breakdown-legend">
            {groups.map(({ id, name, value, asset, color }) => {
              const row = <>
                <dt><span className="overview-dot" style={{ backgroundColor: color }} />
                  {asset && <AssetIcon asset={asset} size={18} />}{name}</dt>
                <dd><span>{formatShare(value)}</span><strong>{formatValuation(value, currency)}</strong></dd>
              </>;
              // Hover or focus previews a row in the details card; a click keeps it there until cleared.
              return (
                <div key={id} className={`allocation-row${highlight(id)}${pinned === id ? " is-pinned" : ""}`}
                  style={{ "--slice": color } as React.CSSProperties}
                  role="button" tabIndex={0} aria-pressed={pinned === id}
                  onPointerEnter={() => enter(id)} onPointerLeave={leave}
                  onFocus={() => enter(id)} onBlur={leave} onClick={() => toggle(id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(id); }
                    else if (event.key === "Escape") clear();
                  }}>
                  {row}
                </div>
              );
            })}
          </dl>
        ) : (
          <div className="allocation-message" role="status">
            <strong>{t(loading ? "Loading…" : incomplete || missing ? "Portfolio value unavailable" : "No holdings yet")}</strong>
            {!loading && !incomplete && !missing && <p>{t("Portfolio allocation will appear once funds are credited.")}</p>}
          </div>
        )}
      </div>
      {funded && (incomplete || missing) && <p className="allocation-note">{t("Available prices only")}</p>}
    </section></Panel>
  );
}

/**
 * The value card's content while a slice is explored: what the slice holds, asset by asset, in its
 * own units and in the display currency. Long lists show the largest holdings and a count of the rest.
 */
export function AllocationBreakdown({ focus, limit = 3 }: { focus: AllocationFocus; limit?: number }) {
  const { t } = useTranslation();
  const shown = focus.members.slice(0, limit);
  const rest = focus.members.length - shown.length;
  return (
    <div key={focus.id} className={`allocation-breakdown${focus.pinned ? " is-pinned" : ""}`}
      style={{ "--slice": focus.color } as React.CSSProperties}>
      <div className="allocation-breakdown-title">
        <span className="overview-dot" style={{ backgroundColor: focus.color }} />{focus.name}
        <span className="allocation-breakdown-share">{focus.share}</span>
      </div>
      <strong className="allocation-breakdown-value">{focus.value}</strong>
      <ul>
        {shown.map((member) => (
          <li key={member.asset}>
            <AssetIcon asset={member.asset} size={22} />
            <span className="allocation-breakdown-asset"><b>{member.asset}</b><small>{member.quantity}</small></span>
            <span className="allocation-breakdown-member-share">{member.share}</span>
            <strong>{member.value}</strong>
          </li>
        ))}
      </ul>
      {rest > 0 && <p className="allocation-breakdown-more">{t("and {{count}} more", { count: rest })}</p>}
      {/* A kept slice returns to the total from the bottom of the card, away from the card's own header actions.
          A preview reserves the same space hidden, so the card never changes height under the pointer. */}
      <div className="allocation-breakdown-footer" hidden={!focus.pinned}>
        <button type="button" className="allocation-breakdown-return" onClick={focus.clear}>
          <ArrowLeft size={15} aria-hidden="true" />
          {t("Return to summary")}
        </button>
      </div>
    </div>
  );
}
