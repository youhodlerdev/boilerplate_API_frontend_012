import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { observer } from "mobx-react-lite";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { DataBoundary } from "./data/DataBoundary";
import { Authenticator, type AuthenticatorFactor } from "./data/profile";
import { SessionNode } from "./data/session";
import { AuthenticatorForm } from "./forms/AuthenticatorForm";
import type { AuthenticatorArgs } from "./forms/AuthenticatorForm/state";
import { Button } from "./ui/button";
import { Panel } from "./ui/panel";

export function AuthenticatorStatus({ loading, enabled }: { loading: boolean; enabled?: boolean }) {
  const { t } = useTranslation();
  const status = enabled === undefined ? undefined : enabled ? "enabled" : "disabled";
  return (
    <span className="verification-status" data-status={status} role="status">
      {t(loading ? "Checking…" : enabled === undefined ? "Status unavailable" : enabled ? "Enabled" : "Not set up")}
    </span>
  );
}

/** The authenticator app setting. The panel stays in place, with its status, while the setting loads or fails. */
export function SecuritySettings() {
  return (
    <DataBoundary fallback={<AuthenticatorPanel loading />}
      failure={({ retry }) => <AuthenticatorPanel onRetry={retry} />}>
      <CurrentAuthenticator />
    </DataBoundary>
  );
}

const CurrentAuthenticator = observer(function CurrentAuthenticator() {
  const authenticator = FrondReact.useNode(Authenticator, Frond.Args.none);
  const session = FrondReact.useNode(SessionNode, Frond.Args.none);
  const { prepare, enable, disable } = authenticator.actions;
  // Changing the setting ends the session on every device; the session node then commits the sign-out.
  return (
    <AuthenticatorPanel factor={authenticator.result}
      steps={{ prepare, enable, disable, onChanged: () => session.actions.refresh() }} />
  );
});

const AuthenticatorPanel = observer(function AuthenticatorPanel({ factor, steps, loading = false, onRetry }: {
  /** The loaded setting; absent while it loads or after it failed to load. */
  factor?: AuthenticatorFactor;
  steps?: Omit<AuthenticatorArgs, "enabled">;
  loading?: boolean;
  /** Reloads the setting after a failed read. */
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const enabled = factor?.enabled;
  const canManage = factor?.canManage !== false;
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);

  function cancel() {
    setEditing(false);
    requestAnimationFrame(() => editButton.current?.focus());
  }

  return (
    <Panel asChild className="profile-detail-card rounded-[16px]"><section aria-labelledby="authenticator-title">
      <div className="profile-detail-leading">
        <span className="profile-section-icon" aria-hidden="true"><LockKeyhole size={23} /></span>
        <div>
          <h2 id="authenticator-title">{t("Authenticator app")}</h2>
          <p>{t(enabled
            ? "You’ll enter a code from your app when you sign in."
            : "Protect your sign-in with a code from an authenticator app.")}</p>
        </div>
        <AuthenticatorStatus loading={loading} enabled={enabled} />
      </div>

      {!canManage && (
        <p className="wallet-note profile-preview-note">
          {t("In this local preview, you can view your settings. Set up an authenticator in your connected Sandbox wallet.")}
        </p>
      )}
      {factor?.localPreview && canManage && (
        <p className="wallet-note profile-preview-note">
          {t("For this local test account, use the password wallet-preview.")}
        </p>
      )}
      {canManage && !editing && enabled !== undefined && (
        <div className="profile-detail-actions">
          <Button
            variant={enabled ? "secondary" : "primary"}
            className="text-[12px]"
            type="button"
            ref={editButton}
            onClick={() => setEditing(true)}
          >
            {t(enabled ? "Disable authenticator" : "Set up authenticator")}
            <ArrowRight size={17} aria-hidden="true" />
          </Button>
        </div>
      )}
      {onRetry && (
        <div className="profile-detail-actions">
          <Button variant="secondary" type="button" className="text-[12px]" onClick={onRetry}>{t("Try again")}</Button>
        </div>
      )}

      {canManage && editing && enabled !== undefined && steps && (
        <AuthenticatorForm enabled={enabled} {...steps} onCancel={cancel} />
      )}
    </section></Panel>
  );
});
