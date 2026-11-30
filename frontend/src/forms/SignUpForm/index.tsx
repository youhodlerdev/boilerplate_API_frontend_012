import { observer } from "mobx-react-lite";
import { useTranslation } from "react-i18next";
import { PasswordField, TextField } from "../core/fields";
import { useFormState } from "../core/Form";
import { AuthFormShell } from "../auth/shared";
import { SignUpFormState } from "./state";

export const SignUpForm = observer(function SignUpForm({ ready, ...args }: ConstructorParameters<typeof SignUpFormState>[0] & { ready: boolean }) {
  const { t } = useTranslation();
  const form = useFormState(() => new SignUpFormState(args));
  return (
    <AuthFormShell form={form} ready={ready} submitLabel="Create account" unavailable="Registration is not available yet.">
      {/* The name is only shown in the wallet; customers sign in with their email address. */}
      <TextField field={form.field("name")} autoComplete="name" maxLength={80} required />
      <TextField field={form.field("email")} maxLength={254} type="email" autoComplete="email"
        placeholder="name@company.com" required />
      <PasswordField field={form.field("password")} hint={t("At least 8 characters.")}
        maxLength={1024} autoComplete="new-password" required />
      <PasswordField field={form.field("confirmPassword")} toggleLabel="Show password confirmation"
        maxLength={1024} autoComplete="new-password" required />
    </AuthFormShell>
  );
});
