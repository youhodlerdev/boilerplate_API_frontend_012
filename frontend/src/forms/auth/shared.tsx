import { ArrowRight, LoaderCircle } from "lucide-react";
import { observer } from "mobx-react-lite";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { AuthResponse } from "../../data/session";
import { Form } from "../core/Form";

export type AuthArgs<TInput> = {
  /** One sign-in step on the session node; the node commits the MFA challenge or the signed-in session. */
  readonly submit: (input: TInput) => Promise<AuthResponse>;
};

/** Shared sign-in card body: request error, the field set, submit button and availability note. */
export const AuthFormShell = observer(function AuthFormShell({ form, ready, submitLabel, unavailable, children }: {
  form: { submitting: boolean; apiError: string };
  ready: boolean;
  submitLabel: string;
  unavailable: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const busy = form.submitting;
  return (
    <Form form={form} className="login-form" aria-busy={busy}>
      <fieldset disabled={!ready || busy}>
        <div className="login-fields">{children}</div>
        <button className="button login-submit" type="submit">
          {t(submitLabel)}
          {busy ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
        </button>
      </fieldset>
      {!ready && <p className="login-disabled">{t(unavailable)}</p>}
    </Form>
  );
});
