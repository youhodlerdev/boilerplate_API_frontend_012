import { z } from "zod";
import { ApiError } from "./errors.js";

export type Fetch = typeof fetch;
export class JsonHttp {
  constructor(
    private base: string,
    private fetcher: Fetch = fetch,
  ) {}
  async request<T>(
    path: string,
    schema: z.ZodType<T>,
    options: {
      token?: string;
      method?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {},
  ): Promise<T> {
    const url = `${this.base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
    let response: Response;
    try {
      response = await this.fetcher(url, {
        method: options.method || "GET",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: {
          accept: "application/json",
          ...(options.body !== undefined
            ? { "content-type": "application/json" }
            : {}),
          ...(options.token
            ? { authorization: `Bearer ${options.token}` }
            : {}),
          ...options.headers,
        },
        ...(options.body !== undefined
          ? { body: JSON.stringify(options.body) }
          : {}),
      });
    } catch {
      throw new ApiError(
        502,
        "upstream_unavailable",
        "Upstream is unavailable",
      );
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const fault = z
        .object({ code: z.string(), data: z.unknown().optional() })
        .safeParse(body);
      if (response.status === 401 && fault.success && fault.data.code === "insufficient_user_authentication" &&
          ["/action-tokens", "/withdrawals", "/conversions", "/internal-transfers"].includes(path))
        throw new ApiError(428, "step_up_required", "Confirm this operation with two-step verification");
      if (fault.success && fault.data.code === "insufficient_user_authentication")
        throw new ApiError(428, "mfa_required", "Sign in again with MFA");
      if (
        response.status === 422 &&
        fault.success &&
        fault.data.code === "not_admissible"
      ) {
        const detail = z.object({ reason: z.string() }).safeParse(fault.data.data);
        if (path === "/funding-endpoints" && detail.success && detail.data.reason === "legal_acceptance_required")
          throw new ApiError(428, "cvu_agreement_required", "Payment account agreement acceptance is required");
        if (detail.success && detail.data.reason === "CLIENT_NOT_VERIFIED")
          throw new ApiError(
            422,
            "client_verification_required",
            "Customer verification is required",
          );
      }
      if (path === "/kyc/me/sessions" && fault.success) {
        if (response.status === 404 && fault.data.code === "verification_not_started")
          throw new ApiError(404, "verification_not_started", "No verification session has started yet");
        if (response.status === 400 && fault.data.code === "legal_form_required")
          throw new ApiError(400, "legal_form_required", "Select the company legal form");
        if (response.status === 400 && fault.data.code === "flow_unresolved")
          throw new ApiError(400, "flow_unresolved", "Verification is unavailable for these details");
        if (response.status === 409 && fault.data.code === "verification_not_startable")
          throw new ApiError(409, "verification_not_startable", "Refresh the verification status");
      }
      if ([409, 422].includes(response.status))
        throw new ApiError(response.status, "action_unavailable", "Operation is not available; check account and routing status");
      if (response.status === 429)
        throw new ApiError(429, "rate_limited", "Try again later");
      const oauth = z.object({ error: z.string() }).safeParse(body);
      if (
        response.status === 401 ||
        (oauth.success && oauth.data.error === "invalid_grant")
      )
        throw new ApiError(401, "session_expired", "Sign in again");
      if (response.status === 403)
        throw new ApiError(403, "access_denied", "Access is denied");
      if (response.status === 404)
        throw new ApiError(404, "resource_not_found", "Resource is unavailable");
      if (response.status === 428)
        throw new ApiError(428, "mfa_required", "Sign in again with MFA");
      if (response.status === 400)
        throw new ApiError(
          400,
          "upstream_rejected",
          "Upstream rejected the request",
        );
      throw new ApiError(
        502,
        "upstream_unavailable",
        "Upstream is unavailable",
      );
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success)
      throw new ApiError(
        502,
        "invalid_upstream_response",
        "Unexpected upstream response",
      );
    return parsed.data;
  }
}
