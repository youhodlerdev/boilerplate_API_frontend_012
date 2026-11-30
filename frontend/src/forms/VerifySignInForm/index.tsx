import { observer } from "mobx-react-lite";
import { useEffect, useRef } from "react";
import { TextField } from "../core/fields";
import { useFormState } from "../core/Form";
import { AuthFormShell } from "../auth/shared";
import { VerifySignInFormState } from "./state";

export const VerifySignInForm = observer(function VerifySignInForm({ ready, ...args }: ConstructorParameters<typeof VerifySignInFormState>[0] & { ready: boolean }) {
  const form = useFormState(() => new VerifySignInFormState(args));
  const code = useRef<HTMLInputElement>(null);
  const busy = form.submitting;
  // The challenge replaces the password step; move focus to the code once it can be typed.
  useEffect(() => {
    if (ready && !busy) code.current?.focus();
  }, [ready, busy]);
  return (
    <AuthFormShell form={form} ready={ready} submitLabel="Verify"
      unavailable="Sign-in will be available once the connection is configured.">
      <TextField ref={code} field={form.field("code")} autoComplete="one-time-code" inputMode="numeric"
        maxLength={6} required />
    </AuthFormShell>
  );
});
