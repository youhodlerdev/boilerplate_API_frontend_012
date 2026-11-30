import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { Wallet } from "lucide-react";
import { observer } from "mobx-react-lite";
import type { Account } from "./api";
import { ClientAccounts } from "./data/wallet";

/** Distinct wallet colours; an account keeps its colour as long as the account list keeps its order. */
export const accountToneCount = 8;

/**
 * The colour slot of an account: its position in the customer's account list, so accounts in one
 * workspace never share a colour until there are more accounts than colours. Unknown accounts fall
 * back to a stable hash of the ID.
 */
export function accountTone(accountId: string, accountIds: readonly string[] = []) {
  const index = accountIds.indexOf(accountId);
  if (index >= 0) return index % accountToneCount;
  let hash = 0;
  for (const char of accountId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % accountToneCount;
}

/** A wallet glyph on the account's own colour, used wherever an account is picked or named. */
export const AccountIcon = observer(function AccountIcon({ accountId, size = 26 }: { accountId: string; size?: number }) {
  // useNodeRead: the colour is decorative. Icons render at once with the hashed colour while the
  // account list loads or after it fails, instead of suspending every picker and list they sit in.
  const accounts = FrondReact.useNodeRead(ClientAccounts, Frond.Args.none);
  const tone = accountTone(accountId, accounts._tag === "Ready" ? accounts.node.accounts.map(({ id }) => id) : undefined);
  return (
    <span className={`account-icon account-tone-${tone}`} aria-hidden="true"
      data-size={size >= 36 ? "large" : size <= 22 ? "small" : undefined}>
      <Wallet size={Math.round(size * 0.78)} strokeWidth={1.9} />
    </span>
  );
});

export function accountOption(account: Pick<Account, "id" | "display_name">, label?: string) {
  return {
    value: account.id,
    label: label ?? (account.display_name || account.id),
    keywords: account.id,
    icon: <AccountIcon accountId={account.id} />,
  };
}
