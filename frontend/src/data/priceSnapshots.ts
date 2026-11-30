// Leaf module: browser sessionStorage for indicative price quotes. Owned by AccountPrices only.
// Exposes one stored quote per request path and viewer, so a reload or another view of the same
// account keeps the quote it already showed until the quote expires. Fail-safe: without storage
// (private mode, quota, no window) nothing is cached and every read goes to the service.

export type DisplayCurrency = "USD" | "EUR";
export type Price = { asset: string; price: string; change_24h: string | null };
export type PriceResponse = { quote_asset: DisplayCurrency; prices: Price[]; expires_at?: number };
export type PriceSnapshot = { readonly expiresAt: number; readonly data: PriceResponse };

/** The stored quote for `key` while it is still valid; an expired or malformed entry is removed. */
export function readSnapshot(key: string, now = Date.now()): PriceSnapshot | undefined {
  let snapshot: PriceSnapshot | undefined;
  try {
    snapshot = JSON.parse(sessionStorage.getItem(key) ?? "null") ?? undefined;
  } catch { /* storage unavailable or unreadable */ }
  if (snapshot && snapshot.expiresAt > now && Array.isArray(snapshot.data?.prices)) return snapshot;
  try { sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
  return undefined;
}

export function writeSnapshot(key: string, snapshot: PriceSnapshot) {
  try { sessionStorage.setItem(key, JSON.stringify(snapshot)); } catch { /* the node result still holds it */ }
}
