import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { Wallet } from "lucide-react";
import { observer } from "mobx-react-lite";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Account } from "../../api";
import { DataBoundary, Failure, Loading } from "../../data/DataBoundary";
import { ClientAccounts } from "../../data/wallet";
import { WalletDialog } from "../../WalletActions";
import { Form, useFormState, useLatestCallback } from "../core/Form";
import { TextField } from "../core/fields";
import { CreateAccountFormState } from "./state";

type CreateAccountProps = {
  /** Unused: the account list node signs the request with the session's token. */
  csrf?: string;
  onClose: () => void;
  /** Runs after the account list already includes the new account. */
  onCreated: (account: Account) => void | Promise<void>;
};

export function CreateAccountForm({ onClose, onCreated }: CreateAccountProps) {
  const { t } = useTranslation();
  const shell = (body: ReactNode) =>
    <WalletDialog icon={<Wallet size={21} />} title={t("Create account")} onClose={onClose}>{body}</WalletDialog>;
  // The account list is normally loaded already; otherwise the dialog waits for it or offers Try again.
  return (
    <DataBoundary fallback={shell(<Loading />)} failure={(props) => shell(<Failure {...props} />)}>
      <CreateAccountDialog onClose={onClose} onCreated={onCreated} />
    </DataBoundary>
  );
}

const CreateAccountDialog = observer(function CreateAccountDialog({ onClose, onCreated }: CreateAccountProps) {
  const { t } = useTranslation();
  const accounts = FrondReact.useNode(ClientAccounts, Frond.Args.none);
  const create = useLatestCallback(accounts.actions.create);
  const created = useLatestCallback(onCreated);
  const form = useFormState(() => new CreateAccountFormState({ create, onCreated: created }));
  const busy = form.submitting;
  return (
    <WalletDialog icon={<Wallet size={21} />} title={t("Create account")} onClose={() => { if (!busy) onClose(); }}>
      <Form form={form} className="wallet-form">
        <TextField field={form.field("accountName")} maxLength={120} required />
        <div className="wallet-form-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>{t("Cancel")}</button>
          <button className="button" type="submit" disabled={busy}>{t(busy ? "Please wait…" : "Create account")}</button>
        </div>
      </Form>
    </WalletDialog>
  );
});
