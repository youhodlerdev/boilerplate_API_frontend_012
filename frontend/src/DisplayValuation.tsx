import * as FrondReact from "@frondruntime/react";
import { useCallback, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { decimalUnits } from "../../shared/validation";
import { exactAmount, type Balance } from "./api";
import { DisplayPrices, displayPriceArgs, type DisplayCurrency, type Prices } from "./data/market";

export type { DisplayCurrency, Prices } from "./data/market";
export type ValuedBalance = { accountId: string; balance: Balance };
const scale = 10n ** 18n;

// The display currency is a per-viewer preference kept in localStorage and read synchronously
// during render. It stays local UI state rather than a node: nothing in the graph depends on it,
// and an async acquire would first render the default currency. Views in this tab follow a change
// through a window event, other tabs through `storage`.
const currencyChanged = "projectspodone-display-currency";
const memoryCurrency = new Map<string, DisplayCurrency>();

function readCurrency(key: string): DisplayCurrency {
  try {
    const stored = localStorage.getItem(key);
    if (stored === "EUR" || stored === "USD") return stored;
  } catch { /* browser storage unavailable */ }
  return memoryCurrency.get(key) ?? "USD";
}

function subscribeCurrency(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(currencyChanged, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(currencyChanged, onChange);
  };
}

export function useDisplayCurrency(principalId?: string) {
  const key = `projectspodone.display-currency.${principalId}`;
  const currency = useSyncExternalStore(subscribeCurrency, () => readCurrency(key), (): DisplayCurrency => "USD");
  const choose = useCallback((value: DisplayCurrency) => {
    memoryCurrency.set(key, value);
    try { localStorage.setItem(key, value); } catch { /* use the in-memory selection */ }
    window.dispatchEvent(new Event(currencyChanged));
  }, [key]);
  return [currency, choose] as const;
}

export function pricedAssets(balances: Balance[]) {
  return balances.filter(({ total }) => (decimalUnits(total) ?? 0n) > 0n).map(({ asset }) => asset);
}

/**
 * Indicative prices for the given accounts' assets in `currency`, read from the shared per-account
 * price nodes. Call it from an `observer` component, so later quotes re-render and keep refreshing.
 * `principalId` is no longer needed (the session scopes stored quotes) and is ignored.
 */
export function useDisplayPrices(accounts: { id: string; assets: string[] }[], currency: DisplayCurrency, _principalId?: string) {
  const args = displayPriceArgs(accounts, currency);
  // useNodeRead: prices only value balances shown next to them. While they load, the valuation
  // reads "Loading prices…" inline; it never suspends or blanks the balances themselves.
  const read = FrondReact.useNodeRead(DisplayPrices, args);
  const prices: Prices | undefined = read._tag === "Ready" ? read.node.prices : undefined;
  return { prices, pending: read._tag !== "Ready" && args.accounts.length > 0 };
}

export function formatValuation(value: bigint, currency: DisplayCurrency) {
  const absolute = value < 0n ? -value : value;
  const cents = (absolute + scale / 200n) / (scale / 100n);
  const amount = exactAmount(`${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`);
  return `${value < 0n ? "−" : ""}${absolute && !cents ? "< " : ""}${absolute && !cents ? exactAmount("0.01") : amount} ${currency}`;
}

export function balanceValue({ accountId, balance }: ValuedBalance, currency: DisplayCurrency, prices?: Prices) {
  const amount = decimalUnits(balance.total);
  if (amount === null || amount === 0n || balance.asset === currency) return amount;
  const quote = prices?.get(accountId)?.get(balance.asset);
  const rate = quote ? decimalUnits(quote.price) : null;
  return rate && rate > 0n ? amount * rate / scale : null;
}

export function DisplayValuation({ balances, currency, prices, loading, pending, hidden }: {
  balances: ValuedBalance[];
  currency: DisplayCurrency;
  prices?: Prices;
  loading?: boolean;
  pending?: boolean;
  hidden?: boolean;
}) {
  const { t } = useTranslation();
  let total = 0n, missing = 0, priced = 0;
  for (const row of balances) {
    const value = balanceValue(row, currency, prices);
    if (value === null) missing++;
    else if (decimalUnits(row.balance.total)) {
      total += value;
      priced++;
    }
  }
  const waiting = loading || (pending && missing > 0);
  return <div className="display-valuation">
    <strong>{hidden ? "••••" : waiting || (missing && !priced) ? "—" : formatValuation(total, currency)}</strong>
    {!hidden && !loading && (pending && missing ? <small>{t("Loading prices…")}</small> :
      missing > 0 && <small>{t(priced ? "Available prices only" : "Price unavailable")}</small>)}
  </div>;
}
