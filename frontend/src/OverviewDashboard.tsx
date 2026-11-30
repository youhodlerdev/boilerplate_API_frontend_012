import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { observer } from "mobx-react-lite";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import type { Balance } from "./api";
import { assetSections, portfolioAssetSection } from "./assetCatalog";
import { reread } from "./data/controls";
import { NetworkCatalog } from "./data/wallet";
import { AllocationBreakdown, PortfolioAllocation, type AllocationFocus } from "./PortfolioAllocation";
import { balanceValue, DisplayValuation, pricedAssets, useDisplayCurrency, useDisplayPrices } from "./DisplayValuation";
import "./overview-dashboard.css";
import { Callout, CalloutAction } from "./ui/callout";
import { Tooltip } from "./ui/tooltip";

/** One account's balances, as read from its shared AccountBalances node. */
export type AccountBalanceRow = { id: string; items: Balance[] };

/** Which assets the catalog lists as crypto, for grouping balances into categories. */
type CryptoCatalog = {
  /** Undefined while the catalog loads or after it failed. */
  assets?: ReadonlySet<string>;
  pending: boolean;
  error?: unknown;
  retry: () => void;
};
const noCatalog: CryptoCatalog = { pending: false, retry: () => undefined };

/** Renders `children` with the crypto asset catalog, read only where balances need categories. */
export function CryptoAssets({ needed, children }: { needed: boolean; children: (catalog: CryptoCatalog) => ReactNode }) {
  return needed ? <LoadedCryptoAssets>{children}</LoadedCryptoAssets> : children(noCatalog);
}

const LoadedCryptoAssets = observer(function LoadedCryptoAssets({ children }: { children: (catalog: CryptoCatalog) => ReactNode }) {
  // useNodeRead: categories only group balances that are already shown. While the catalog loads the
  // groups wait inline, and a failure shows a notice with Try again instead of blanking the balances.
  const read = FrondReact.useNodeRead(NetworkCatalog, Frond.Args.none);
  const controls = FrondReact.useNodeControls(NetworkCatalog, Frond.Args.none);
  return children({
    assets: read._tag === "Ready" ? read.node.assets : undefined,
    pending: read._tag !== "Ready" && read._tag !== "Error",
    error: read._tag === "Error" ? read.error : undefined,
    retry: () => void reread(controls),
  });
});

export type Valuation = ReturnType<typeof valuationOf>;

function valuationOf(
  rows: AccountBalanceRow[] | undefined,
  currency: ReturnType<typeof useDisplayCurrency>[0],
  display: ReturnType<typeof useDisplayPrices>,
  catalog: CryptoCatalog,
) {
  const sectionFor = (asset: string) => portfolioAssetSection(asset, catalog.assets);
  const valuedBalances = (rows ?? []).flatMap(({ id, items }) => items.map((balance) => ({ accountId: id, balance })));
  return { currency, display, catalog, sectionFor, valuedBalances, grouping: catalog.pending };
}

/** Values the given balances in the viewer's display currency and hands the valuation to `children`. */
export const PortfolioValuation = observer(function PortfolioValuation({ rows, principalId, children }: {
  rows?: AccountBalanceRow[];
  principalId?: string;
  children: (valuation: Valuation) => ReactNode;
}) {
  const [currency] = useDisplayCurrency(principalId);
  const accounts = (rows ?? []).map(({ id, items }) => ({ id, assets: pricedAssets(items) }));
  const display = useDisplayPrices(accounts, currency);
  return (
    <CryptoAssets needed={accounts.some(({ assets }) => assets.length > 0)}>
      {(catalog) => children(valuationOf(rows, currency, display, catalog))}
    </CryptoAssets>
  );
});

// Lighter tints of the overview allocation colours so the segments read on the forest summary card.
const mixColors = { fiat: "#f0c879", stablecoin: "#8fe0d6", crypto: "#a9e39a", other: "#c9b8f0" } as const;

/**
 * The total and asset mix across several accounts. `rows` is undefined while balances load and
 * after one of them failed (`failed`); each account card then shows its own state.
 */
export function AccountsPortfolio({ rows, loading, failed = false, principalId }: {
  rows?: AccountBalanceRow[];
  loading: boolean;
  failed?: boolean;
  principalId?: string;
}) {
  return (
    <PortfolioValuation rows={rows} principalId={principalId}>
      {(valuation) => <AccountsPortfolioView rows={rows} loading={loading} failed={failed} valuation={valuation} />}
    </PortfolioValuation>
  );
}

function AccountsPortfolioView({ rows, loading, failed, valuation }: {
  rows?: AccountBalanceRow[];
  loading: boolean;
  failed: boolean;
  valuation: Valuation;
}) {
  const { t } = useTranslation();
  const { currency, display, sectionFor, valuedBalances, grouping } = valuation;
  const unavailable = loading || grouping || !rows;
  const sections = assetSections.filter(({ kind }) => kind !== "other" || valuedBalances.some(({ balance }) =>
    sectionFor(balance.asset) === kind)).map(({ kind, label }) => {
    const balances = valuedBalances.filter(({ balance }) => sectionFor(balance.asset) === kind);
    const value = balances.reduce((sum, row) => sum + (balanceValue(row, currency, display.prices) ?? 0n), 0n);
    return { kind, label, balances, value };
  });
  const total = sections.reduce((sum, { value }) => sum + value, 0n);
  const share = (value: bigint) => total > 0n ? Number(value * 10000n / total) / 100 : 0;
  const percent = (value: bigint) => `${Math.round(share(value))}%`;
  const ready = !unavailable && !display.pending;
  return (
    <section className="accounts-portfolio" aria-label={t("All accounts")}>
      <div className="accounts-portfolio-total">
        <h2>{t("Total across {{count}} accounts", { count: rows?.length ?? 0 })}</h2>
        <DisplayValuation balances={valuedBalances} currency={currency} {...display} loading={unavailable} />
        {failed && <p role="status">{t("Some account balances could not be loaded.")}</p>}
      </div>
      <div className="accounts-portfolio-mix">
        <div className="accounts-portfolio-bar" role="img" aria-label={ready && total > 0n
          ? t("Allocation: {{parts}}", { parts: sections.map(({ label, value }) => `${t(label)} ${percent(value)}`).join(", ") })
          : t("Allocation will appear once funds are credited.")}>
          {ready && total > 0n && sections.filter(({ value }) => value > 0n).map(({ kind, value }) => (
            <span key={kind} style={{ width: `${share(value)}%`, backgroundColor: mixColors[kind] }} />
          ))}
        </div>
        <dl>
          {sections.map(({ kind, label, balances, value }) => (
            <div key={kind}>
              <dt><span className="accounts-portfolio-dot" style={{ backgroundColor: mixColors[kind] }} aria-hidden="true" />{t(label)}
                {ready && total > 0n && <small>{percent(value)}</small>}</dt>
              <dd><DisplayValuation balances={balances} currency={currency} {...display} loading={unavailable} /></dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/**
 * The overview's allocation chart and value card. `rows` is undefined while balances load and
 * when some could not be read (`failed`), which shows a notice whose Try again calls `onRefresh`.
 */
export function OverviewDashboard({ rows, loading, failed = false, onRefresh, valuation }: {
  rows?: AccountBalanceRow[];
  loading: boolean;
  failed?: boolean;
  onRefresh: () => void;
  valuation: Valuation;
}) {
  const { t } = useTranslation();
  const { currency, display, catalog, sectionFor, valuedBalances, grouping } = valuation;
  const balancesUnavailable = !rows;
  // Exploring the allocation chart swaps the total for the hovered slice's breakdown.
  const [focus, setFocus] = useState<AllocationFocus | null>(null);

  return (
    <div className="overview-dashboard">
      {(failed || catalog.error !== undefined) && (
        <Callout>
          <span>{t(failed ? "Some account balances could not be loaded." : "Asset categories are unavailable.")}</span>
          <CalloutAction onClick={failed ? onRefresh : catalog.retry}>{t("Try again")}</CalloutAction>
        </Callout>
      )}
      <div className="portfolio-pair">
        {/* The chart on the left drives the details card on the right. */}
        <PortfolioAllocation balances={valuedBalances} currency={currency} prices={display.prices}
          sectionFor={sectionFor} loading={loading || grouping || display.pending}
          incomplete={failed || balancesUnavailable} onFocusChange={setFocus} />
        <section className="portfolio-balance overview-value-card" aria-labelledby="portfolio-value-heading">
          {/* The total speaks for itself; the heading only names the region for assistive technology. */}
          <h2 id="portfolio-value-heading" className="visually-hidden">{t("Estimated portfolio value")}</h2>
          {/* Refresh sits in the corner, so the card's content starts on the chart card's heading line. */}
          <div className="overview-value-actions">
            <Tooltip content={t("Refresh")}>
              <button type="button" className="portfolio-refresh" onClick={onRefresh} disabled={loading}
                aria-label={t("Refresh")}>
                <RefreshCw size={17} className={loading ? "spin" : undefined} aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
          {focus ? <AllocationBreakdown focus={focus} /> : (
            <>
              <DisplayValuation balances={valuedBalances} currency={currency} {...display}
                loading={loading || balancesUnavailable || failed} />
              <p className="allocation-hint">{t("Point at the chart for details, click to keep them here.")}</p>
              <Link to="/history" className="portfolio-history">
                {t("Transaction history")} <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
