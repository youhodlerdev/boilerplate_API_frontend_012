import { Coins } from "lucide-react";

// Wallet currency artwork from ui-andaria/apps/frontend/public/coins.
const icons = import.meta.glob<string>("./assets/coins/*.png", {
  eager: true,
  import: "default",
  query: "?url&no-inline",
});

export function AssetIcon({ asset, size = 22 }: { asset: string; size?: number }) {
  const src = icons[`./assets/coins/${asset.toLowerCase()}.png`];
  return src ? (
    <img className="asset-icon" src={src} width={size} height={size} alt="" aria-hidden="true" />
  ) : (
    <Coins className="asset-icon" width={size} height={size} aria-hidden="true" />
  );
}

export function assetOption(asset: string, value = asset, label = asset) {
  return { value, label, icon: <AssetIcon asset={asset} /> };
}
