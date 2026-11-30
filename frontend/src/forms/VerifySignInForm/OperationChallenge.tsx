import { ShieldCheck } from "lucide-react";
import { observer } from "mobx-react-lite";
import { useTranslation } from "react-i18next";
import { Actions } from "../../ui/actions";
import { Button } from "../../ui/button";
import { ModalForm } from "../../ui/dialog";
import { Form, useFormState, useLatestCallback } from "../core/Form";
import { TextField } from "../core/fields";
import { VerifySignInFormState } from "./state";

export const OperationChallenge = observer(function OperationChallenge({ submit, onCancel }: {
  submit: (input: { readonly code: string }) => Promise<unknown>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const submitCode = useLatestCallback(submit);
  const form = useFormState(() => new VerifySignInFormState({ submit: submitCode }));
  return (
    <ModalForm open onOpenChange={open => { if (!open) onCancel(); }} dismissible={!form.submitting}
      title={t("Verify this operation")} icon={<ShieldCheck size={20} />} size="narrow">
      <p className="mb-4 text-muted">{t("Enter the code from your authenticator app.")}</p>
      <Form form={form} className="wallet-form">
        <TextField field={form.field("code")} autoComplete="one-time-code" inputMode="numeric"
          maxLength={6} required disabled={form.submitting} />
        <Actions>
          <Button type="button" variant="secondary" disabled={form.submitting} onClick={onCancel}>{t("Go back")}</Button>
          <Button type="submit" disabled={form.submitting}>{t(form.submitting ? "Checking…" : "Verify")}</Button>
        </Actions>
      </Form>
    </ModalForm>
  );
});
