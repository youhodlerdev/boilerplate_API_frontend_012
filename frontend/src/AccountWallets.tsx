import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff, Plus, RefreshCw, Trash2, WalletCards, Wallet } from "lucide-react";
import { exactAmount, type Balance, type Operation } from "./api";
import { assetSection, assetSections, sortCatalogChoices, type AssetKind } from "./assetCatalog";
import { historyLink as historyLinkOptions } from "./walletNavigation";
import { AssetIcon } from "./AssetIcon";
import { AllocationBreakdown, PortfolioAllocation, type AllocationFocus } from "./PortfolioAllocation";
import { AssetPickerDialog } from "./AssetPickerDialog";
import { balanceValue, DisplayValuation, formatValuation, pricedAssets, useDisplayCurrency, useDisplayPrices } from "./DisplayValuation";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";
import { Callout, CalloutAction } from "./ui/callout";
import { Tooltip } from "./ui/tooltip";
import { hasBalance, readPreferences, walletPreferencesKey, type Preferences } from "./accountAssets";


// An observer: the price reads below reach React only through MobX (Frond 0.7), so without it a
// re-read quote would leave the valuation stale.
export const AccountWallets = observer(function AccountWallets({
  accountId, principalId, active, heading: Heading, balances, deposits, choices, cryptoAssets, assetActions,
  loading, error, onRefresh, choicesError,
}: {
  accountId: string;
  principalId?: string;
  active: boolean;
  heading: "h2" | "h3";
  balances?: Balance[];
  deposits?: Operation[];
  choices: Map<string, AssetKind>;
  cryptoAssets?: ReadonlySet<string>;
  assetActions: (asset: string) => ReactNode;
  loading: boolean;
  error?: string;
  choicesError?: string;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const EmptyHeading = Heading === "h2" ? "h3" : "h4";
  const firstAdded = useRef<string | undefined>(undefined);
  const key = walletPreferencesKey(principalId, accountId);
  const [prefs, setPrefs] = useState(() => readPreferences(key));
  const [showHidden, setShowHidden] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);
  // Exploring the allocation chart swaps the total for the hovered slice's breakdown.
  const [focus, setFocus] = useState<AllocationFocus | null>(null);
  // false: closed; "all": every category (first asset); otherwise one category's block.
  const [adding, setAdding] = useState<false | "all" | AssetKind>(false);
  const [currency] = useDisplayCurrency(principalId);
  const display = useDisplayPrices(balances ? [{ id: accountId, assets: pricedAssets(balances) }] : [], currency, principalId);
  const sectionFor = (asset: string) => assetSection(asset, choices.get(asset) ?? (cryptoAssets?.has(asset) ? "crypto" : undefined));
  const byAsset = new Map(balances?.map((balance) => [balance.asset, balance]));
  const receipts = new Map<string, string[]>();
  for (const deposit of deposits ?? []) {
    if (!["settled", "ledger_visible"].includes(deposit.status)) continue;
    const asset = deposit.principal_amount.currency;
    const ids = receipts.get(asset) ?? [];
    ids.push(deposit.id);
    receipts.set(asset, ids);
  }
  const addedByActivity = new Set([
    ...(balances ?? []).filter(hasBalance).map(({ asset }) => asset),
    ...[...receipts].filter(([asset, ids]) => ids.some((id) => !prefs.removed[asset]?.includes(id))).map(([asset]) => asset),
  ]);
  const selected = new Set([...prefs.added, ...addedByActivity]);
  const hiddenCount = [...selected].filter((asset) => prefs.hidden.includes(asset)).length;
  const candidates = sortCatalogChoices([...choices].filter(([asset]) => !selected.has(asset))
    .map(([asset, kind]) => ({ asset, kind })));
  const visible = [...selected].filter((asset) => showHidden || !prefs.hidden.includes(asset)).sort();
  const hasAssets = selected.size > 0;
  const empty = !hasAssets && !loading && !error && balances !== undefined && deposits !== undefined;
  const canAddFirst = active && candidates.length > 0;
  const canRemove = Boolean(balances && deposits) && !loading && !error;

  function updatePrefs(update: (current: Preferences) => Preferences) {
    const next = update(readPreferences(key, prefs));
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* available for this visit */ }
    setPrefs(next);
  }
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key) setPrefs(readPreferences(key));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  useEffect(() => {
    const newAssets = [...addedByActivity].filter((asset) => !prefs.added.includes(asset));
    if (!newAssets.length) return;
    updatePrefs((current) => ({
      ...current,
      added: [...new Set([...current.added, ...newAssets])],
    }));
  });

  useEffect(() => {
    if (!adding && firstAdded.current) {
      document.getElementById(titleId + firstAdded.current)?.focus({ preventScroll: true });
      firstAdded.current = undefined;
    }
  }, [adding, titleId]);

  function remove(asset: string) {
    if (!canRemove || hasBalance(byAsset.get(asset))) return;
    updatePrefs(({ added, hidden, removed }) => ({
      added: added.filter((item) => item !== asset),
      hidden: hidden.filter((item) => item !== asset),
      removed: { ...removed, [asset]: receipts.get(asset) ?? removed[asset] ?? [] },
    }));
  }
  const amount = (value?: string) => hideAmounts ? "••••" : balances ? exactAmount(value ?? "0") : "—";

  const addAssetsButton = (className?: string) => <Button variant={hasAssets ? "secondary" : "primary"} type="button"
    className={className} aria-haspopup="dialog" onClick={() => setAdding("all")}>
    <Plus size={16} aria-hidden="true" />{t("Add assets")}
  </Button>;

  const emptyPanel = (
    <div className="first-asset">
      <div className="first-asset-copy">
        <EmptyHeading>{t(canAddFirst ? "Add your first asset" : "No assets yet")}</EmptyHeading>
        <p>{t(canAddFirst ? "Choose the assets you want to track. Incoming funds appear here automatically."
          : "Incoming funds appear here automatically.")}</p>
        {canAddFirst && addAssetsButton("mt-[14px] min-h-10")}
      </div>
      <div className="first-asset-art" aria-hidden="true">
        <span className="first-asset-tile"><WalletCards size={38} strokeWidth={1.5} /></span>
        {canAddFirst && <span className="first-asset-coins">
          {candidates.slice(0, 3).map(({ asset }) => <AssetIcon key={asset} asset={asset} size={29} />)}
        </span>}
      </div>
    </div>
  );
  const valuedBalances = (balances ?? []).map((balance) => ({ accountId, balance }));
  const historyLink = (
    <Link className="account-history-link" {...historyLinkOptions(accountId)}>
      {t("Account transactions")} <ArrowRight size={15} aria-hidden="true" />
    </Link>
  );

  return (
    <section className="account-balances account-wallets" aria-labelledby={titleId}>
      <div className="account-balances-heading">
        <div>
          <Heading id={titleId}>{t("Balances")}</Heading>
          {hasAssets && <IconButton showTooltip={false}
            onClick={() => setHideAmounts(!hideAmounts)} label={t(hideAmounts ? "Show amounts" : "Hide amounts")}>
            {hideAmounts ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </IconButton>}
        </div>
        {!hasAssets && <IconButton label={t("Refresh")} onClick={onRefresh}>
          <RefreshCw size={16} aria-hidden="true" />
        </IconButton>}
      </div>
      {/* The same overview everywhere an account's balances appear: account page and My accounts. */}
      <div className="account-overview">
        {/* The chart on the left drives the details card on the right; an empty account keeps its prompt on the right. */}
        {!empty && hasAssets && !hideAmounts && (
          <PortfolioAllocation balances={valuedBalances} currency={currency} prices={display.prices} loading={!balances || display.pending}
            incomplete={Boolean(error)} sectionFor={sectionFor} onFocusChange={setFocus} />
        )}
        <section className="portfolio-balance account-value-card" aria-label={t("Estimated account value")}>
          <div className="portfolio-balance-head"><h2>{t("Estimated account value")}</h2><Wallet size={21} aria-hidden="true" /></div>
          {focus ? <AllocationBreakdown focus={focus} /> : (
            <>
              <DisplayValuation balances={valuedBalances} currency={currency} {...display} loading={!balances || Boolean(error)} hidden={hideAmounts} />
              {hasAssets && !hideAmounts && <p className="allocation-hint">{t("Point at the chart for details, click to keep them here.")}</p>}
              {historyLink}
            </>
          )}
        </section>
        {empty && emptyPanel}
      </div>
      {hasAssets && <div className="account-wallets-tools">
        {hiddenCount > 0 && <Button variant="text" type="button"
          aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
          {t(showHidden ? "Collapse hidden assets" : "Show hidden assets ({{count}})", { count: hiddenCount })}
        </Button>}
        <Button variant="text" type="button" onClick={onRefresh}>
          <RefreshCw size={15} aria-hidden="true" />{t("Refresh")}
        </Button>
      </div>}
      {active && adding && <AssetPickerDialog onClose={() => setAdding(false)}
        only={adding === "all" ? undefined : adding}
        choices={adding === "all" ? candidates : candidates.filter(({ asset, kind }) => assetSection(asset, kind) === adding)}
        onAdd={(assets) => {
          if (!hasAssets) firstAdded.current = assets[0];
          updatePrefs((current) => ({ ...current, added: [...new Set([...current.added, ...assets])] }));
          setAdding(false);
        }} />}
      {(error || choicesError) && <Callout>
        <span>{t(error || choicesError || "")}</span>
        <CalloutAction onClick={onRefresh}>{t("Try again")}</CalloutAction>
      </Callout>}
      {!empty && !hasAssets && canAddFirst && (error || choicesError) && addAssetsButton()}
      {(loading || (!hasAssets && !deposits && !error && !choicesError)) && <p role="status" className="wallet-muted">{t("Loading data…")}</p>}
      {hasAssets ? (
        <div className="wallet-sections">
          {assetSections.filter(({ kind }) => kind !== "other" || [...selected].some((asset) => sectionFor(asset) === kind))
            .map(({ kind, label }) => {
            const assets = visible.filter((asset) => sectionFor(asset) === kind);
            const owned = [...selected].some((asset) => sectionFor(asset) === kind);
            const addable = kind !== "other" && candidates.some(({ asset, kind: choice }) => assetSection(asset, choice) === kind);
            const headingId = `${titleId}-${kind}`;
            return <section key={kind} className="wallet-section" aria-labelledby={headingId}>
              <div className="wallet-section-heading">
                <EmptyHeading id={headingId}>{t(label)}</EmptyHeading>
                {/* The section clips its rounded corners, so the tooltip opens downward, inside it. */}
                {active && kind !== "other" && <Tooltip align="end" side="bottom"
                  content={addable ? undefined : t("All available assets in this category are added.")}>
                  <Button variant="secondary" size="sm" type="button" aria-haspopup="dialog"
                    aria-label={t("Add assets to {{category}}", { category: t(label) })} disabled={!addable}
                    onClick={() => setAdding(kind as AssetKind)}>
                    <Plus size={15} aria-hidden="true" />{t("Add assets")}
                  </Button>
                </Tooltip>}
              </div>
              <div className="account-wallet-table">
                <table className="balance-table" aria-labelledby={headingId}>
                  <thead>
                    <tr>
                      <th scope="col">{t("Asset")}</th>
                      <th scope="col">{t("Available")}</th>
                      <th scope="col">{t("Held")}</th>
                      <th scope="col">{t("Total")}</th>
                      {active && <th scope="col">{t("Actions")}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {assets.map((asset) => {
                    const row = byAsset.get(asset);
                    const hidden = prefs.hidden.includes(asset);
                    const toggleText = t(hidden ? "Show {{asset}}" : "Hide {{asset}}", { asset });
                    const removeText = t("Remove {{asset}}", { asset });
                    const showEstimate = !hideAmounts && row && asset !== currency && hasBalance(row);
                    const valuation = showEstimate ? balanceValue({ accountId, balance: row }, currency, display.prices) : null;
                    return <tr key={asset} className={hidden ? "wallet-hidden-row" : undefined}>
                      <th scope="row">
                        <Link id={titleId + asset} className="wallet-asset-symbol account-asset-link" aria-label={asset}
                          to="/accounts/$id/assets/$asset" params={{ id: accountId, asset }}>
                          <AssetIcon asset={asset} size={24} />
                          <span>{asset}</span>
                        </Link>
                      </th>
                      <td><span className="wallet-cell-label" aria-hidden="true">{t("Available")}</span><span>{amount(row?.available)}</span></td>
                      <td><span className="wallet-cell-label" aria-hidden="true">{t("Held")}</span><span>{amount(row?.held)}</span></td>
                      <td><span className="wallet-cell-label" aria-hidden="true">{t("Total")}</span><span>{amount(row?.total)}</span>
                        {showEstimate && <small className="wallet-estimate">{valuation != null
                          ? `≈ ${formatValuation(valuation, currency)}`
                          : t(display.pending ? "Loading prices…" : "Price unavailable")}</small>}
                      </td>
                      {active && <td>
                        <div className="wallet-row-tools">
                          {assetActions(asset)}
                          <IconButton size="xs" className="max-[680px]:size-[38px]" label={toggleText}
                            onClick={() => updatePrefs((current) => ({
                              ...current,
                              hidden: hidden ? current.hidden.filter((item) => item !== asset) : [...current.hidden, asset],
                            }))}>
                            {hidden ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
                          </IconButton>
                          <IconButton size="xs" className="max-[680px]:size-[38px]" label={removeText} tooltipAlign="end"
                            tooltip={t(hasBalance(row) ? "Assets with funds can be hidden" : "Remove {{asset}}", { asset })}
                            disabled={!canRemove || hasBalance(row)} onClick={() => remove(asset)}>
                            <Trash2 size={16} aria-hidden="true" />
                          </IconButton>
                        </div>
                      </td>}
                    </tr>;
                    })}
                    {!assets.length && (
                      <tr className="wallet-section-empty-row">
                        <td colSpan={active ? 5 : 4}>
                          {t(owned ? "Your assets are hidden." : "No assets in this category yet.")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>;
          })}
        </div>
      ) : !empty && hiddenCount > 0 && !loading && !error ? (
        <p className="balance-empty"><EyeOff size={18} aria-hidden="true" />{t("Your assets are hidden.")}</p>
      ) : null}
    </section>
  );
});
