import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Coins, Search } from "lucide-react";
import { AssetIcon } from "./AssetIcon";
import { assetSection, catalogSections, type AssetKind } from "./assetCatalog";
import { WalletDialog } from "./WalletActions";
import { Button } from "./ui/button";
import { DialogFooter } from "./ui/dialog";

export function AssetPickerDialog({ choices, only, onAdd, onClose }: {
  choices: { asset: string; kind: AssetKind }[];
  /** Limits the picker to one category, for an Add assets button inside that category's block. */
  only?: AssetKind;
  onAdd: (assets: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const filter = query.trim().toUpperCase();
  const matches = choices.filter(({ asset }) => asset.includes(filter));
  const selected = checked.filter((asset) => choices.some((choice) => choice.asset === asset));
  return (
    <WalletDialog icon={<Coins size={21} />} title={t("Add assets")} onClose={onClose}>
      <label className="search-field asset-picker-search">
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label={t("Search assets")}
          placeholder={t("Search assets")} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="asset-picker-list">
        {filter && !matches.length ? <p role="status">{t("No matching assets")}</p> :
          catalogSections.filter(({ kind }) => !only || kind === only).map(({ kind, label }) => {
            const group = matches.filter((choice) => assetSection(choice.asset, choice.kind) === kind);
            if (filter && !group.length) return null;
            return <fieldset key={kind}>
              <legend>{t(label)}</legend>
              {group.length ? group.map(({ asset }) => (
                <label key={asset} className="asset-picker-option">
                  <AssetIcon asset={asset} size={23} />
                  <span>{asset}</span>
                  <input type="checkbox" checked={checked.includes(asset)} onChange={(event) => {
                    const enabled = event.target.checked;
                    setChecked((current) => enabled ? [...current, asset] : current.filter((item) => item !== asset));
                  }} />
                </label>
              )) : <p>{t("No assets to add")}</p>}
            </fieldset>;
          })}
      </div>
      <DialogFooter className="mt-[18px] gap-2">
        <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
        <Button disabled={!selected.length} onClick={() => onAdd(selected)}>
          {selected.length ? t("Add selected ({{count}})", { count: selected.length }) : t("Add selected")}
        </Button>
      </DialogFooter>
    </WalletDialog>
  );
}
