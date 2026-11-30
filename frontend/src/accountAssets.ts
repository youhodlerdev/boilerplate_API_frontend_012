import { decimalUnits } from "../../shared/validation";
import type { Balance } from "./api";

// The assets a customer keeps in an account: the wallets they added on the account page (a per-viewer
// preference in this browser) plus every asset that holds funds. Operation forms offer only these.

export type Preferences = { added: string[]; hidden: string[]; removed: Record<string, string[]> };
const emptyPreferences: Preferences = { added: [], hidden: [], removed: {} };
const assetCode = /^[A-Z0-9]{1,16}$/;

export const walletPreferencesKey = (principalId: string | undefined, accountId: string) =>
  `projectspodone.asset-wallets.${principalId ?? "customer"}.${accountId}`;

export function readPreferences(key: string, fallback = emptyPreferences): Preferences {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Preferences;
    return {
      added: parsed.added.filter((asset) => assetCode.test(asset)),
      hidden: parsed.hidden.filter((asset) => assetCode.test(asset)),
      removed: Object.fromEntries(Object.entries(parsed.removed).filter(
        ([asset, ids]) => assetCode.test(asset) && Array.isArray(ids),
      )),
    };
  } catch {
    return fallback;
  }
}


export function hasBalance(balance?: Balance) {
  return Boolean(balance && [balance.available, balance.held, balance.total].some(
    (value) => (decimalUnits(value) ?? 0n) > 0n,
  ));
}

/** Assets the account's wallet list shows: added by the customer or holding funds. */
export function accountAssets(principalId: string | undefined, accountId: string, balances: readonly Balance[]) {
  return new Set([
    ...readPreferences(walletPreferencesKey(principalId, accountId)).added,
    ...balances.filter(hasBalance).map(({ asset }) => asset),
  ]);
}
