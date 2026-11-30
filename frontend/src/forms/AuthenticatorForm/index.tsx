import { observer } from "mobx-react-lite";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Form, useFormState, useLatestCallback } from "../core/Form";
import { PasswordField, TextField } from "../core/fields";
import { AuthenticatorFormState, type AuthenticatorArgs } from "./state";
import { unseal } from "../../sensitive";

/** Sets up or disables the authenticator app for the signed-in customer. */
export const AuthenticatorForm = observer(function AuthenticatorForm({ onCancel, ...args }: AuthenticatorArgs & {
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const prepare = useLatestCallback(args.prepare);
  const enable = useLatestCallback(args.enable);
  const disable = useLatestCallback(args.disable);
  const changed = useLatestCallback(args.onChanged);
  const form = useFormState(() => new AuthenticatorFormState({
    enabled: args.enabled, prepare, enable, disable, onChanged: changed,
  }));
  const container = useRef<HTMLDivElement>(null);
  // The direction this form was opened for: the node commits the new state before the session
  // refresh signs the customer out, and the open form must not flip to the other direction meanwhile.
  const { enabled } = form.args;
  const setup = form.step.setup;
  const busy = form.submitting;
  // Render-scoped focus: move focus to the field the current step needs, the password first and the
  // code after scanning. Wait until the field set is enabled again: the step changes while the request
  // is still in flight.
  useEffect(() => {
    if (busy) return;
    container.current?.querySelector<HTMLInputElement>(`input[name="${setup && !enabled ? "code" : "password"}"]`)?.focus();
  }, [setup, enabled, busy]);
  return (
    <Form form={form} className="profile-security-form">
      <fieldset disabled={busy}>
        <legend>{t(enabled ? "Confirm deactivation" : setup ? "Connect your app" : "Confirm your password")}</legend>
        <div ref={container} className="profile-security-fields">
          {(!setup || enabled) && (
            <PasswordField field={form.field("password")} autoComplete="current-password" maxLength={1024} required />
          )}
          {setup && (
            <div className="profile-authenticator-setup">
              <img src={unseal(setup.qr)} width="200" height="200" alt={t("Authenticator setup QR code")} />
              <div>
                <p>{t("Scan this QR code in your authenticator app, or enter the setup key manually. Setup expires in 10 minutes.")}</p>
                <dl><dt>{t("Setup key")}</dt><dd><code>{unseal(setup.secret)}</code></dd></dl>
              </div>
            </div>
          )}
          {(setup || enabled) && (
            <TextField field={form.field("code")} autoComplete="one-time-code" inputMode="numeric" maxLength={6} required />
          )}
        </div>
        {(setup || enabled) && (
          <p className="profile-security-note">{t("Changing this setting signs you out on all devices.")}</p>
        )}
        <div className="profile-detail-actions">
          <button className="button" type="submit">
            {t(busy ? "Please wait…" : enabled ? "Disable authenticator" : setup ? "Enable authenticator" : "Continue")}
          </button>
          <button className="button secondary" type="button" onClick={onCancel}>{t("Cancel")}</button>
        </div>
      </fieldset>
    </Form>
  );
});
