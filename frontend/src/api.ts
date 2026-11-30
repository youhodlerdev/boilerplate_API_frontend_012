import i18n from "./i18n";
export type Status = {
  signup?: boolean;
  localSimulation?: boolean;
  integration: "configured" | "not_configured";
  sessions: boolean;
};
export type Session = {
  state: "anonymous" | "authenticated";
  csrfToken: string;
  capabilities?: string[];
  principal?: { id: string; display_name: string | null; email: string | null };
};
export type Account = {
  id: string;
  display_name?: string;
  status: "active" | "suspended" | "closed";
};
export type Balance = {
  asset: string;
  available: string;
  held: string;
  total: string;
};
export type Operation = {
  id: string;
  principal_amount: { value: string; currency: string };
  status: string;
  created_at: string;
  target_currency?: string | null;
  target_amount?: { value: string; currency: string } | null;
  ledger_posted_target_amount?: { value: string; currency: string } | null;
  settled_at?: string | null;
  posted_at?: string | null;
  family_params?: { source_ref?: string; target_ref?: string } | null;
};
export type Page<T> = { items: T[]; next_page_token: string | null };
export type Pair = {
  id: string;
  source_currency: string;
  target_currency: string;
  min_source_amount: string;
  max_source_amount: string;
  active: boolean;
};
export type Network = {
  code: string;
  display_name: string;
  assets: string[];
  active: boolean;
  /** Withdrawal list only: assets usable on this network for the account now. Absent when unknown. */
  available_assets?: string[];
};
export class RequestError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
export async function api<T>(
  path: string,
  options: { signal?: AbortSignal; body?: unknown; csrf?: string; key?: string } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
      method: options.body === undefined ? "GET" : "POST",
      headers: {
        accept: "application/json",
        ...(options.key ? { "idempotency-key": options.key } : {}),
        ...(options.body === undefined
          ? {}
          : {
              "content-type": "application/json",
              "x-csrf-token": options.csrf || "",
            }),
      },
      ...(options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new RequestError(0, "network_error");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const code = result?.error?.code || "service_unavailable";
    if (response.status === 401 && (!path.startsWith("/auth/") || path === "/auth/step-up"))
      window.dispatchEvent(new Event("session-lost"));
    if (code === "agreement_required") window.dispatchEvent(new Event("agreements:wallet"));
    if (code === "cvu_agreement_required") window.dispatchEvent(new Event("agreements:cvu"));
    throw new RequestError(response.status, code);
  }
  if (!result) throw new RequestError(502, "invalid_upstream_response");
  return result as T;
}
export function errorText(error: unknown): string {
  if (!(error instanceof RequestError))
    return "The request could not be completed. Try again.";
  const messages: Record<string, string> = {
    signup_unavailable: "Registration is not available yet.",
    signup_conflict: "These registration details are unavailable. Sign in or contact support.",
    signup_pending: "Your registration is saved. Retry with the same email address and password. If it stays pending, contact support.",
    integration_not_configured: "The connection is not configured yet.",
    invalid_credentials: "Check your email, password or verification code.",
    session_expired: "Your session has ended. Sign in again.",
    access_denied: "You don’t have access to this data.",
    resource_not_found: "You don’t have access to this data.",
    client_context_required:
      "A client account is required. Contact your administrator.",
    client_verification_required: "Complete customer verification before trying again.",
    invalid_mfa_code: "Enter a new code from your authenticator app.",
    mfa_setup_expired: "Start authenticator setup again.",
    mfa_already_enabled: "Authenticator is already enabled.",
    mfa_required: "Sign in again with MFA verification.",
    mfa_method_unavailable: "No TOTP method is available. Contact your administrator.",
    step_up_required: "The operation still requires stronger authentication.",
    agreement_required: "Accept the required agreements to continue.",
    cvu_agreement_required: "Accept the required agreements to continue.",
    csrf_failed: "Reload the page and try again.",
    rate_limited: "Too many requests. Try again later.",
    network_error: "Cannot reach the server. Check your connection.",
    legal_form_required: "Select your company’s legal form to continue.",
    flow_unresolved: "Verification is unavailable for these details. Contact your administrator.",
    verification_not_startable: "Your verification status has changed. Check the current status.",
    upstream_rejected: "The service rejected the request. Check your access settings.",
    recipient_changed: "Recipient details changed. Preview the operation again.",
    invalid_request: "Check the completed fields.",
    insufficient_funds: "Insufficient available funds.",
    preview_expired: "This estimate has expired. Preview the amount again.",
    action_unavailable: "Operation unavailable. Check the account and recipient status.",
  };
  return (
    messages[error.code] || "The service is temporarily unavailable. Try again."
  );
}
export function exactAmount(value: string, locale = i18n.language) {
  const [integer, fraction] = value.split(".");
  const parts = new Intl.NumberFormat(locale).formatToParts(10000.1);
  const group = parts.find((part) => part.type === "group")?.value ?? ",";
  const separator = parts.find((part) => part.type === "decimal")?.value ?? ".";
  return (
    integer.replace(/\B(?=(\d{3})+(?!\d))/g, group) +
    (fraction ? `${separator}${fraction}` : "")
  );
}
export function formatUnits(units: bigint) {
  const scale = 10n ** 18n;
  const fraction = (units % scale).toString().padStart(18, "0").replace(/0+$/, "");
  return exactAmount(`${units / scale}${fraction ? `.${fraction}` : ""}`);
}
