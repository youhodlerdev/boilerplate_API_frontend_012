import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { observer } from "mobx-react-lite";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useRouterState } from "@tanstack/react-router";
import { returnLink, walletReturnPath } from "./walletNavigation";
import {
  ArrowLeft, ArrowUpRight, Check, ChevronRight, CircleUserRound, Clock, Coins, Copy, IdCard, LockKeyhole, LogOut,
  Mail, RefreshCw, ScanFace, ShieldCheck,
} from "lucide-react";
import { RequestError, type Session } from "./api";
import { assetOption } from "./AssetIcon";
import { DataBoundary, failureText, sourceError } from "./data/DataBoundary";
import { Authenticator } from "./data/profile";
import { CustomerVerification } from "./data/wallet";
import { AuthenticatorStatus, SecuritySettings } from "./SecuritySettings";
import { VerificationStatus, verificationCapabilities, type Verification } from "./VerificationStatus";
import { useLatestCallback } from "./forms/core/Form";
import { VerificationApplicantForm } from "./forms/VerificationApplicantForm";
import { notifyError } from "./notifications";
import { useDisplayCurrency } from "./DisplayValuation";
import { SearchSelect } from "./SearchSelect";
import "./profile.css";
import { Button } from "./ui/button";
import { Panel } from "./ui/panel";
import { Callout } from "./ui/callout";
import { Tooltip } from "./ui/tooltip";

const displayCurrencyOptions = [assetOption("USD"), assetOption("EUR")];

export function Profile({ session, onSignOut }: { session: Session; onSignOut: () => Promise<void> }) {
  const { t } = useTranslation();
  const { principal } = session;
  const canReadAccounts = session.capabilities?.includes("accounts.read");
  const canViewVerification = verificationCapabilities.some(name => session.capabilities?.includes(name));
  const [currency, setCurrency] = useDisplayCurrency(principal?.id);
  const currencyId = useId();
  const [signingOut, setSigningOut] = useState(false);
  const name = principal?.display_name?.trim();
  const initials = name?.split(/\s+/).slice(0, 2)
    .map((word) => Array.from(word)[0]).join("").toLocaleUpperCase();
  return (
    <div className="profile-page">
      <h1 className="profile-title">{t("My profile")}</h1>
      {!canReadAccounts && <p>{t("Your enterprise has not enabled account access.")}</p>}
      <div className="profile-overview">
        <section className="profile-identity" aria-labelledby="profile-identity-name">
          <span className="profile-avatar" aria-hidden="true">
            {initials || <CircleUserRound size={30} />}
          </span>
          <div className="profile-identity-copy">
            <h2 id="profile-identity-name">{name || t("Account details")}</h2>
            <div className="profile-identity-meta">
              {principal?.email
                ? <IdentityChip icon={<Mail size={15} />} value={principal.email} label={t("Email address")}
                    copyLabel={t("Copy email address")} />
                : <span className="profile-chip">{t("Email address unavailable")}</span>}
              {principal?.id && (
                <IdentityChip icon={<IdCard size={15} />} value={principal.id} label={t("Customer ID")}
                  copyLabel={t("Copy customer ID")} display={`${principal.id.slice(0, 8)}…${principal.id.slice(-4)}`} />
              )}
            </div>
          </div>
          <button type="button" className="profile-signout" disabled={signingOut} onClick={async () => {
            setSigningOut(true);
            try { await onSignOut(); } finally { setSigningOut(false); }
          }}>
            <LogOut size={16} aria-hidden="true" />{t(signingOut ? "Signing out…" : "Sign out")}
          </button>
        </section>

        <section className="profile-section" aria-labelledby="profile-settings-title">
          <h2 id="profile-settings-title">{t("Account settings")}</h2>
          <Panel asChild className="profile-links rounded-[16px]"><div>
            {canViewVerification && <SettingsLink
              to="/profile/verification"
              icon={<ShieldCheck size={22} />}
              title={t("Customer verification")}
              status={
                <DataBoundary fallback={<VerificationStatus loading />} failure={() => <VerificationStatus loading={false} />}>
                  <CurrentVerificationStatus />
                </DataBoundary>
              }
            />}
            <SettingsLink
              to="/profile/security"
              icon={<LockKeyhole size={21} />}
              title={t("Two-step verification")}
              status={
                <DataBoundary fallback={<AuthenticatorStatus loading />} failure={() => <AuthenticatorStatus loading={false} />}>
                  <CurrentAuthenticatorStatus />
                </DataBoundary>
              }
            />
            {canReadAccounts && <div className="profile-settings-link profile-currency">
              <span className="profile-section-icon" aria-hidden="true"><Coins size={22} /></span>
              <span className="profile-setting-copy">
                <strong id={currencyId}>{t("Display currency")}</strong>
                <span id={`${currencyId}-hint`}>{t("Currency for estimated asset values.")}</span>
              </span>
              <SearchSelect className="profile-setting-status" options={displayCurrencyOptions}
                value={currency} label={t("Display currency")} placeholder={currency}
                labelledBy={currencyId} describedBy={`${currencyId}-hint`}
                onSelect={(value) => { if (value === "USD" || value === "EUR") setCurrency(value); }} />
            </div>}
          </div></Panel>
        </section>
      </div>
    </div>
  );
}

// Each settings status loads on its own: a slow or failed read changes only its status label.
const CurrentVerificationStatus = observer(function CurrentVerificationStatus() {
  const verification = FrondReact.useNode(CustomerVerification, Frond.Args.none);
  return <VerificationStatus loading={false} status={verification.result.status} />;
});

const CurrentAuthenticatorStatus = observer(function CurrentAuthenticatorStatus() {
  const authenticator = FrondReact.useNode(Authenticator, Frond.Args.none);
  return <AuthenticatorStatus loading={false} enabled={authenticator.result.enabled} />;
});

/** A value from the signed-in identity, shown in full to assistive tech and copyable in one click. */
function IdentityChip({ icon, value, label, copyLabel, display }: {
  icon: ReactNode;
  value: string;
  label: string;
  copyLabel: string;
  display?: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  // Render-scoped: the "Copied" confirmation reverts after two seconds.
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <span className="profile-chip">
      <span aria-hidden="true">{icon}</span>
      <span className="profile-chip-value" dir="ltr" title={display ? value : undefined}>
        {display ? <><span aria-hidden="true">{display}</span><span className="visually-hidden">{label}: {value}</span></> : value}
      </span>
      <Tooltip tone="inverse" content={t(copied ? "Copied" : "Copy")}>
        <button type="button" className="profile-chip-copy" aria-label={copyLabel}
          onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => notifyError("Copy manually"))}>
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </button>
      </Tooltip>
    </span>
  );
}

function SettingsLink({ to, icon, title, status }: {
  to: "/profile/verification" | "/profile/security";
  icon: ReactNode;
  title: string;
  status: ReactNode;
}) {
  const id = useId();
  return (
    <Link className="profile-settings-link" to={to} aria-labelledby={id} aria-describedby={`${id}-status`}>
      <span className="profile-section-icon" aria-hidden="true">{icon}</span>
      <span className="profile-setting-copy">
        <strong id={id}>{title}</strong>
      </span>
      <span id={`${id}-status`} className="profile-setting-status">{status}</span>
      <ChevronRight className="profile-setting-arrow" size={18} aria-hidden="true" />
    </Link>
  );
}

function ProfileSubpage({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const returnTo = useRouterState({ select: (state) => state.location.state.returnTo });
  const back = walletReturnPath(returnTo ?? "/profile");
  const label = back === "/" ? "Overview" : back.includes("/assets/") ? "Back to asset"
    : back.startsWith("/accounts/") ? "Back to account" : "My profile";
  const heading = useRef<HTMLHeadingElement>(null);
  // Render-scoped focus: a subpage announces its heading when it opens.
  useEffect(() => { heading.current?.focus(); }, [title]);
  return (
    <div className="profile-page">
      <Link className="profile-back" {...returnLink(back)}>
        <ArrowLeft size={17} aria-hidden="true" />
        {t(label)}
      </Link>
      <h1 className="profile-title" ref={heading} tabIndex={-1}>{title}</h1>
      {children}
    </div>
  );
}


export function ProfileVerification() {
  const { t } = useTranslation();
  return (
    <ProfileSubpage title={t("Customer verification")}>
      <DataBoundary fallback={<VerificationDetail loading />}
        failure={({ error, retry }) => <VerificationDetail error={error} onRefresh={retry} />}>
        <CurrentVerification />
      </DataBoundary>
    </ProfileSubpage>
  );
}

const CurrentVerification = observer(function CurrentVerification() {
  // Node state, not only the node: "Refresh status" shows its progress and failure in the status label.
  const verification = FrondReact.useNodeState(CustomerVerification, Frond.Args.none);
  const controls = FrondReact.useNodeControls(CustomerVerification, Frond.Args.none);
  const { node, operation, operationFailure } = verification;
  const refreshing = operation._tag === "Running" && operation.kind === "refresh";
  const refreshFailure = operationFailure?.kind === "refresh" ? operationFailure : undefined;
  return (
    <VerificationDetail
      verification={refreshing || refreshFailure ? undefined : node.result}
      loading={refreshing}
      error={refreshFailure?.error}
      onRefresh={() => void controls.refresh()}
      start={(input) => node.actions.start(input)}
    />
  );
});

/** The verification status card. Without `verification` it shows the status as loading or unavailable. */
function VerificationDetail({ verification, loading = false, error, onRefresh, start }: {
  verification?: Verification;
  loading?: boolean;
  error?: unknown;
  onRefresh?: () => void;
  /** `CustomerVerification.start`: requests a provider link. */
  start?: (input: Record<string, string>) => Promise<{ readonly verification_link: string }>;
}) {
  const { t } = useTranslation();
  const status = verification?.status;
  const canStart = verification?.linkAvailable && status !== "verified" && status !== "in_review";
  // These states already have a Sumsub applicant, so the customer continues it instead of starting over.
  const resumable = status === "in_progress" || status === "resubmission_required" || status === "submitted";
  const canStartOwn = verification?.canStart === true && !canStart;
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const continueLink = useRef<HTMLAnchorElement>(null);
  const openedProvider = useRef(false);
  const refreshOnReturn = useLatestCallback(() => {
    if (!openedProvider.current || document.visibilityState !== "visible") return;
    openedProvider.current = false;
    setLink("");
    onRefresh?.();
  });
  // Bridge: the customer completes verification in the provider's tab, which the graph cannot observe.
  // When this tab is shown again it calls the node's refresh and drops the one-time link; nothing else.
  useEffect(() => {
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [refreshOnReturn]);
  const canContinue = canStart || Boolean(canStartOwn && link);
  // Render-scoped focus: a newly issued link takes focus so the customer can open it right away.
  useEffect(() => {
    if (link && canContinue) continueLink.current?.focus();
  }, [link, canContinue]);
  /** Requests a link: `{}` resumes an existing applicant, applicant details start one. Resolves with the error code. */
  async function requestLink(input: Record<string, string>): Promise<string | undefined> {
    if (!canStartOwn || busy || !start) return;
    setBusy(true);
    try {
      const result = await start(input);
      setLink(result.verification_link);
      setEditing(false);
    } catch (failure) {
      const error = sourceError(failure);
      // A BFF without session resume rejects the empty request as invalid; ask for the applicant details instead.
      const resumeUnsupported = !Object.keys(input).length && error instanceof RequestError && error.code === "invalid_request";
      if (error instanceof RequestError && (error.code === "verification_not_started" || resumeUnsupported) &&
          status !== "submitted") {
        setEditing(true);
        return error.code;
      }
      if (error instanceof RequestError && error.code === "verification_not_startable")
        onRefresh?.();
      notifyError(error instanceof RequestError && error.code === "upstream_rejected"
        ? "The verification service declined this request. Check the applicant details or contact support." : failureText(failure));
      return error instanceof RequestError ? error.code : undefined;
    } finally {
      setBusy(false);
    }
  }
  const guidance = status === "submitted"
    ? "Associated parties may still need to verify their identity in Sumsub."
    : status === "verified"
      ? "You can now use features that require customer verification."
      : status === "in_review"
        ? "Check back here for the outcome of your review."
        : status === "resubmission_required" && (canContinue || canStartOwn)
          ? "Sumsub needs updated information. Continue verification to resubmit it."
          : canContinue
            ? "Continue to Sumsub to complete verification."
            : verification?.localPreview
              ? "A connected Sandbox account is required to get a Sumsub link."
              : canStartOwn
                ? resumable
                  ? "Continue verification to get a fresh Sumsub link."
                  : "Start verification to get your personal Sumsub link."
                : "Ask your administrator for a verification link.";
  return (
    <>
      <Panel asChild className="profile-detail-card verification-card rounded-[16px]"><section aria-labelledby="verification-detail-title">
        <div className="profile-detail-leading">
          <span className="profile-section-icon" aria-hidden="true"><ShieldCheck size={24} /></span>
          <div>
            <h2 id="verification-detail-title">{t(verification?.localPreview ? "Sumsub link unavailable" : "Verification status")}</h2>
            {status && <p>{t(guidance)}</p>}
          </div>
          <div className="verification-tools">
            <VerificationStatus loading={loading} status={status} />
            <Button variant="secondary" type="button" className="min-h-[38px]" disabled={loading || busy || !onRefresh} onClick={onRefresh}>
              <RefreshCw size={16} className={loading ? "spin" : ""} aria-hidden="true" />
              {t("Refresh status")}
            </Button>
          </div>
        </div>
        {error !== undefined && (
          <Callout className="m-[16px_clamp(18px,2.2vw,28px)]">{t(failureText(error))}</Callout>
        )}
        <div className="profile-detail-actions verification-primary">
          {canContinue && (
            <Button asChild className="text-[12px]"><a ref={continueLink} onClick={() => { openedProvider.current = true; }} href={canStart ? "/api/verification/link" : link} target="_blank" rel="noreferrer">
              {t(canStart && !resumable ? "Start verification" : canStart ? "Continue verification" : "Continue to Sumsub")}
              <ArrowUpRight size={17} aria-hidden="true" />
            </a></Button>
          )}
          {canStartOwn && !link && !editing && (
            <Button type="button" className="text-[12px]" disabled={busy} onClick={() => void requestLink({})}>
              {t(busy ? "Getting link…" : resumable ? "Continue verification" : "Start verification")}
            </Button>
          )}
        </div>
        {canStartOwn && editing && status !== "submitted" && (
          <VerificationApplicantForm request={requestLink} busy={busy} onCancel={() => setEditing(false)} />
        )}
      </section></Panel>
      {(canStart || canStartOwn) && status !== "submitted" && (
        <Panel asChild className="verification-prep"><section aria-labelledby="verification-prep-title">
          <h2 id="verification-prep-title">{t("What you’ll need")}</h2>
          <ul>
            <li><IdCard size={18} aria-hidden="true" />{t("A valid passport, national ID card or driving licence")}</li>
            <li><ScanFace size={18} aria-hidden="true" />{t("A phone or computer with a camera for a quick selfie check")}</li>
            <li><Clock size={18} aria-hidden="true" />{t("About 5–10 minutes")}</li>
          </ul>
          <p>{t("Sumsub guides you through each step. Company verification also asks for registration documents and details of owners and directors.")}</p>
        </section></Panel>
      )}
    </>
  );
}

export function ProfileSecurity() {
  const { t } = useTranslation();
  return (
    <ProfileSubpage title={t("Two-step verification")}>
      <SecuritySettings />
    </ProfileSubpage>
  );
}
