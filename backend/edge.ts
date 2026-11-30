import { z } from "zod";
import { ApiError } from "./errors.js";
import { JsonHttp, type Fetch } from "./http.js";
import * as s from "./schemas.js";

export type Human = { subject: string; clientRef: string };
export function verificationStatus(client: z.infer<typeof s.clientVerification>) {
  // An active KYB workflow can supersede a previously completed stage.
  const status = client.kyb_state ?? client.kyb_stage;
  if (status && status !== "not_started") return status;
  return client.kyc_stage ?? "not_verified";
}

export class Edge {
  readonly http: JsonHttp;
  constructor(base: string, fetcher?: Fetch) {
    this.http = new JsonHttp(base, fetcher);
  }
  exchange(subjectToken: string, audience: string, promotion?: { refresh_token: string; next_refresh_token: string }) {
    return this.http.request("/oauth/token", s.tokenResponse, {
      method: "POST",
      body: {
        grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
        subject_token: subjectToken,
        subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
        requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
        audience,
        ...promotion,
      },
    });
  }
  refresh(refreshToken: string, next: string) {
    return this.http.request("/oauth/token", s.tokenResponse, {
      method: "POST",
      body: {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        next_refresh_token: next,
      },
    });
  }
  revoke(token: string) {
    return this.http.request("/oauth/revoke", z.object({}), {
      method: "POST",
      body: { token, token_type_hint: "refresh_token" },
    });
  }
  async human(token: string, expected?: Human, registration?: {
    enterprise: string;
    findClient: (actorId: string) => Promise<string | null>;
  }) {
    const context = await this.http.request(
      "/me/capabilities",
      s.accessContext,
      { token },
    );
    let clientRef = context.context;
    const profileOnly = !s.clientRef.safeParse(clientRef).success;
    if (profileOnly && registration && context.subject_kind === "user" && !context.capabilities.length &&
        (clientRef === null || clientRef === registration.enterprise)) {
      clientRef = await registration.findClient(context.subject);
    }
    if (context.subject_kind !== "user" || !s.clientRef.safeParse(clientRef).success)
      throw new ApiError(403, "client_context_required", "A client-scoped human identity is required");
    const human = { subject: context.subject, clientRef: clientRef! };
    if (
      expected &&
      (human.subject !== expected.subject ||
        human.clientRef !== expected.clientRef)
    )
      throw new ApiError(403, "access_denied", "Session context changed");
    return { ...human, profileOnly, capabilities: context.capabilities };
  }
  profile(token: string) {
    return this.http.request("/me/profile", s.profile, { token });
  }
  async verification(token: string, human: Human & { capabilities?: readonly string[] }) {
    if (human.capabilities?.includes("kyc.start_own")) {
      try {
        const result = await this.http.request("/kyc/me/status", s.ownVerificationStatus, { token });
        return {
          status: result.status === "not_started" ? "not_verified" : result.status,
          selfStartAllowed: result.can_open_session,
        } as const;
      } catch (error) {
        if (!(error instanceof ApiError && error.code === "resource_not_found" && human.capabilities.includes("clients.read")))
          throw error;
      }
    }
    const ref = s.clientRef.parse(human.clientRef);
    const id = s.uuid.parse(ref.slice("clients/".length));
    const client = await this.http.request(`/clients/${id}`, s.clientVerification, {
      token,
    });
    if (client.id.toLowerCase() !== id.toLowerCase())
      throw new ApiError(502, "invalid_upstream_response", "Client identity mismatch");
    return {
      status: verificationStatus(client),
      selfStartAllowed: client.status === "active" &&
        (client.kyb_state === "resubmission_required" || (client.kyc_stage !== "verified" && client.kyb_stage !== "verified")) &&
        !["verified", "in_review", "rejected"].includes(client.kyb_state ?? ""),
    } as const;
  }
  async accounts(token: string, human: Human, cursor?: string) {
    const query = new URLSearchParams({
      scope_ref: human.clientRef,
      page_size: "50",
      ...(cursor ? { page_token: cursor } : {}),
    });
    const result = await this.http.request(
      `/client-accounts?${query}`,
      s.accountPage,
      { token },
    );
    if (result.items.some((a) => a.scope_ref !== human.clientRef))
      throw new ApiError(
        502,
        "invalid_upstream_response",
        "Account scope mismatch",
      );
    return result;
  }
  async authorizeAccount(token: string, human: Human, id: string) {
    s.uuid.parse(id);
    const result = await this.http.request(
      `/client-accounts/${id}`,
      s.account,
      { token },
    );
    if (result.id !== id || result.scope_ref !== human.clientRef)
      throw new ApiError(403, "access_denied", "Access is denied");
    return result;
  }
  async createAccount(token: string, human: Human, displayName: string, key: string) {
    const account = await this.http.request("/client-accounts", s.account, {
      token,
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: { scope_ref: human.clientRef, display_name: displayName },
    });
    if (account.scope_ref !== human.clientRef)
      throw new ApiError(502, "invalid_upstream_response", "Account scope mismatch");
    return account;
  }
  async balances(token: string, human: Human, id: string) {
    await this.authorizeAccount(token, human, id);
    const result = await this.http.request(
      `/client-accounts/${id}/balances`,
      s.balances,
      { token },
    );
    if (result.items.some((row) => row.owner_ref !== id))
      throw new ApiError(
        502,
        "invalid_upstream_response",
        "Balance owner mismatch",
      );
    return result;
  }
  async history(
    token: string,
    human: Human,
    id: string,
    family: z.infer<typeof s.families>,
    cursor?: string,
  ) {
    await this.authorizeAccount(token, human, id);
    const accountRef = `client-accounts/${id}`;
    const query = new URLSearchParams({
      account_ref: accountRef,
      page_size: "20",
      ...(cursor ? { page_token: cursor } : {}),
    });
    const result = await this.http.request(
      `/${s.families.parse(family)}?${query}`,
      s.operationPage,
      { token },
    );
    if (
      result.items.some(
        (row) =>
          row.account_ref !== accountRef &&
          !(
            family === "internal-transfers" &&
            row.family === "internal_transfer" &&
            row.family_params?.source_ref === row.account_ref &&
            row.family_params?.target_ref === accountRef
          ),
      )
    )
      throw new ApiError(
        502,
        "invalid_upstream_response",
        "Operation account mismatch",
      );
    return result;
  }
}
