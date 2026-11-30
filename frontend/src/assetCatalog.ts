export type AssetKind = "crypto" | "fiat";

// Pickers and balance views both list fiat first, then stablecoins, then crypto.
const crypto = { kind: "crypto", label: "Crypto", tickers: ["BTC", "ETH", "XLM", "XRP"] } as const;
const stablecoin = { kind: "stablecoin", label: "Stablecoins", tickers: ["USDT", "USDC"] } as const;
const fiat = { kind: "fiat", label: "Fiat", tickers: ["USD", "EUR", "GBP", "ARS"] } as const;
export const catalogSections = [fiat, stablecoin, crypto] as const;
export const assetSections = [fiat, stablecoin, crypto, { kind: "other", label: "Other assets" }] as const;

type CatalogChoice = { asset: string; kind: AssetKind };

export function sortCatalogChoices(choices: CatalogChoice[]) {
  return catalogSections.flatMap((section) => {
    const priority: readonly string[] = section.tickers;
    const rank = (asset: string) => {
      const index = priority.indexOf(asset);
      return index < 0 ? priority.length : index;
    };
    return choices.filter(({ asset, kind }) => assetSection(asset, kind) === section.kind)
      .sort((a, b) => rank(a.asset) - rank(b.asset) || a.asset.localeCompare(b.asset));
  });
}

const stablecoins = new Set(["USDC", "USDT", "EURC", "DAI", "USDS", "PYUSD"]);
const fiatCurrencies = new Set(Intl.supportedValuesOf("currency"));

export function assetSection(asset: string, kind?: AssetKind) {
  if (kind === "fiat") return "fiat";
  if (stablecoins.has(asset)) return "stablecoin";
  return kind ?? (fiatCurrencies.has(asset) ? "fiat" : "other");
}

export function portfolioAssetSection(asset: string, cryptoAssets?: ReadonlySet<string>) {
  return assetSection(asset, cryptoAssets?.has(asset) ? "crypto" : undefined);
}
