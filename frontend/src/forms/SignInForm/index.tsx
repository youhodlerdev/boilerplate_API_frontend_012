import { observer } from "mobx-react-lite";
import { PasswordField, TextField } from "../core/fields";
import { useFormState } from "../core/Form";
import { AuthFormShell } from "../auth/shared";
import { SignInFormState } from "./state";

export const SignInForm = observer(function SignInForm({ ready, ...args }: ConstructorParameters<typeof SignInFormState>[0] & { ready: boolean }) {
  const form = useFormState(() => new SignInFormState(args));
  return (
    <AuthFormShell form={form} ready={ready} submitLabel="Sign in"
      unavailable="Sign-in will be available once the connection is configured.">
      <TextField field={form.field("email")} maxLength={254} type="email" autoComplete="username" required />
      <PasswordField field={form.field("password")} maxLength={1024} autoComplete="current-password" required />
    </AuthFormShell>
  );
});
