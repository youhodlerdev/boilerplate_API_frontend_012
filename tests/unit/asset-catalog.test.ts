import { expect, it } from "vitest";
import { sortCatalogChoices, type AssetKind } from "../../frontend/src/assetCatalog";

it("orders available catalog assets by section, reference priority, and then ticker", () => {
  const fiat = new Set(["CHF", "GBP", "ARS", "EUR", "USD"]);
  const choices = ["CHF", "USDC", "XRP", "SOL", "GBP", "DAI", "ARS", "ETH", "AVAX", "USD", "USDT", "XLM", "EUR", "BTC"]
    .map((asset): { asset: string; kind: AssetKind } => ({ asset, kind: fiat.has(asset) ? "fiat" : "crypto" }));

  expect(sortCatalogChoices(choices).map(({ asset }) => asset)).toEqual([
    "USD", "EUR", "GBP", "ARS", "CHF",
    "USDT", "USDC", "DAI",
    "BTC", "ETH", "XLM", "XRP", "AVAX", "SOL",
  ]);
});
