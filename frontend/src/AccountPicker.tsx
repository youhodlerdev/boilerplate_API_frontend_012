import { accountOption } from "./AccountIcon";
import { useId } from "react";
import { Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Account } from "./api";
import { SearchSelect } from "./SearchSelect";

export const allAccounts = "all";

export function AccountPicker({ accounts, selected, loading, onSelect, addressBook, includeAll }: {
  accounts: Account[];
  selected: string;
  loading: boolean;
  onSelect: (id: string) => void;
  addressBook?: boolean;
  includeAll?: boolean;
}) {
  const { t } = useTranslation();
  const labelId = useId();
  const label = t("Account");
  return (
    <div className={addressBook ? "address-account-filter" : "history-account-filter"}>
      <span id={labelId}>{label}</span>
      <SearchSelect
        label={label}
        labelledBy={labelId}
        includeValueInLabel
        icon={<Wallet size={17} aria-hidden="true" />}
        options={[
          ...(includeAll && accounts.length ? [{ value: allAccounts, label: t("All accounts") }] : []),
          ...accounts.map((account) => accountOption(account)),
        ]}
        value={selected}
        onSelect={onSelect}
        placeholder={t(loading ? "Loading data…" : accounts.length ? "Select an account" : "No accounts available")}
        searchLabel={t("Search by account name or ID")}
        searchPlaceholder={t("Search by name or ID")}
        emptyMessage={t("No matching accounts")}
      />
    </div>
  );
}
