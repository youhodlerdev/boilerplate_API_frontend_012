import { describe, expect, it, vi } from "vitest";
import { Edge } from "../../backend/edge.js";
import { decimal, money } from "../../backend/schemas.js";
import { requestOwnVerification } from "../../backend/verification-links.js";
import { exactAmount } from "../../frontend/src/api.js";

const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const human = { subject: id, clientRef: `clients/${id}` };
const account = {
  id,
  resource: "client_account",
  scope_ref: human.clientRef,
  status: "active",
};
const client = {
  id,
  resource: "client",
  status: "active",
  kyc_stage: null,
  kyb_stage: null,
  kyb_state: null,
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });

describe("public Edge adapter", () => {
  it("creates an account with the session's Client scope and server idempotency key", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => json(account, 201));
    const edge = new Edge("https://edge.example/api", fetcher);
    await expect(edge.createAccount("human-token", human, "Reserve", "request-key"))
      .resolves.toMatchObject({ id, scope_ref: human.clientRef });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      "https://edge.example/api/client-accounts",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer human-token",
          "Idempotency-Key": "request-key",
        }),
        body: JSON.stringify({ scope_ref: human.clientRef, display_name: "Reserve" }),
      }),
    );
    fetcher.mockResolvedValueOnce(json({ ...account, scope_ref: `clients/${other}` }, 201));
    await expect(edge.createAccount("human-token", human, "Reserve", "request-key"))
      .rejects.toMatchObject({ code: "invalid_upstream_response" });
  });
  it("preserves /api, human authorization, scope and cursor", async () => {
    const fetcher = vi.fn(async () =>
      json({ items: [account], next_page_token: "next" }),
    );
    const result = await new Edge(
      "https://edge.example/api/",
      fetcher,
    ).accounts("human-token", human, "a/b+?");
    const [url, options] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      `https://edge.example/api/client-accounts?scope_ref=clients%2F${id}&page_size=50&page_token=a%2Fb%2B%3F`,
    );
    expect(options.headers).toMatchObject({
      authorization: "Bearer human-token",
    });
    expect(result.next_page_token).toBe("next");
  });
  it("reads verification for the session Client with its human token and returns only status and eligibility", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => json({
      ...client,
      kyc_stage: "verified",
      metadata: { internal_reference: "private" },
    }));
    const edge = new Edge("https://edge.example/api/", fetcher);
    await expect(edge.verification("human-token", { ...human, subject: other }))
      .resolves.toEqual({ status: "verified", selfStartAllowed: false });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      `https://edge.example/api/clients/${id}`,
      expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer human-token" }) }),
    );
  });
  it.each([
    ["not_started", true, "not_verified"],
    ["resubmission_required", true, "resubmission_required"],
    ["in_review", false, "in_review"],
  ])("uses the dedicated status endpoint for %s", async (state, allowed, status) => {
    const fetcher = vi.fn<typeof fetch>(async () => json({status: state, can_open_session: allowed}));
    const edge = new Edge("https://edge.example/api/", fetcher);
    await expect(edge.verification("human-token", {...human, capabilities: ["clients.read", "kyc.start_own"]}))
      .resolves.toEqual({status, selfStartAllowed: allowed});
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("https://edge.example/api/kyc/me/status",
      expect.objectContaining({headers: expect.objectContaining({authorization: "Bearer human-token"})}));
  });
  it("reads the client projection when older Edge lacks own status and the user may read the client", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ code: "resource_not_found" }, 404))
      .mockResolvedValueOnce(json(client));
    const edge = new Edge("https://edge.example/api", fetcher);
    await expect(edge.verification("human-token", {...human, capabilities: ["clients.read", "kyc.start_own"]}))
      .resolves.toEqual({status: "not_verified", selfStartAllowed: true});
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://edge.example/api/kyc/me/status",
      `https://edge.example/api/clients/${id}`,
    ]);
  });
  it("preserves a refusal by the dedicated status endpoint", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => json({ code: "forbidden_capability_scope" }, 403));
    const edge = new Edge("https://edge.example/api", fetcher);
    await expect(edge.verification("human-token", {...human, capabilities: ["clients.read", "kyc.start_own"]}))
      .rejects.toMatchObject({ status: 403, code: "access_denied" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it.each([
    [null, null, "not_verified"],
    [null, "verified", "verified"],
    ["in_progress", null, "in_progress"],
    ["submitted", null, "submitted"],
    ["in_review", "verified", "in_review"],
    ["resubmission_required", "form_k_ready", "resubmission_required"],
    ["form_k_ready", "form_k_ready", "form_k_ready"],
    ["rejected", "verified", "rejected"],
  ])("maps KYB state %s and stage %s to %s", async (kyb_state, kyb_stage, status) => {
    const edge = new Edge("https://edge.example/api", async () => json({
      ...client, kyb_state, kyb_stage,
    }));
    await expect(edge.verification("human-token", human)).resolves.toMatchObject({ status });
  });
  it.each([
    { ...client, id: other },
    { ...client, kyc_stage: undefined },
    { ...client, kyb_state: "unexpected_state" },
  ])("rejects verification responses that cannot establish this Client's status", async (response) => {
    const edge = new Edge("https://edge.example/api", async () => json(response));
    await expect(edge.verification("human-token", human))
      .rejects.toMatchObject({ status: 502, code: "invalid_upstream_response" });
  });
  it.each([
    ["active", null, null, null, true],
    ["suspended", null, null, null, false],
    ["closed", null, null, null, false],
    ["active", "verified", null, "resubmission_required", true],
    ["active", null, "verified", "resubmission_required", true],
    ["suspended", null, "verified", "resubmission_required", false],
    ["active", null, "verified", "in_progress", false],
    ["active", null, null, "submitted", true],
    ["active", null, null, "in_review", false],
    ["active", null, null, "resubmission_required", true],
    ["active", null, null, "rejected", false],
  ])("checks self-service eligibility for %s / %s / %s / %s", async (status, kyc_stage, kyb_stage, kyb_state, selfStartAllowed) => {
    const edge = new Edge("https://edge.example/api", async () => json({ ...client, status, kyc_stage, kyb_stage, kyb_state }));
    await expect(edge.verification("token", human)).resolves.toMatchObject({ selfStartAllowed });
  });
  it.each([
    [400, "flow_unresolved"],
    [400, "legal_form_required"],
    [404, "verification_not_started"],
  ])("preserves the public verification outcome %s / %s", async (status, code) => {
    const edge = new Edge("https://edge.example/api", async () => json({ code, message: "private upstream detail" }, status));
    await expect(edge.http.request("/kyc/me/sessions", decimal)).rejects.toMatchObject({ status, code });
  });
  it("asks for applicant details when an Edge without resume rejects the empty request", async () => {
    const edge = new Edge("https://edge.example/api", async () => json({ code: "invalid_request", message: "applicant_type: Required" }, 400));
    await expect(requestOwnVerification(edge, "token", {}))
      .rejects.toMatchObject({ status: 404, code: "verification_not_started" });
    await expect(requestOwnVerification(edge, "token", { applicant_type: "individual", country: "CH" }))
      .rejects.toMatchObject({ status: 400, code: "upstream_rejected" });
  });
  it("denies another Client before reading balances", async () => {
    const fetcher = vi.fn(async () =>
      json({ ...account, scope_ref: `clients/${other}` }),
    );
    await expect(
      new Edge("https://edge.example/api", fetcher).balances(
        "token",
        human,
        id,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("rejects an incorrectly scoped list without exposing it", async () => {
    const fetcher = vi.fn(async () =>
      json({
        items: [{ ...account, scope_ref: `clients/${other}` }],
        next_page_token: null,
      }),
    );
    await expect(
      new Edge("https://edge.example/api", fetcher).accounts("token", human),
    ).rejects.toMatchObject({ status: 502 });
  });
  it("retains exact monetary strings and rejects numbers/exponents", async () => {
    const value = "999999999999999999999999999999.123456789012345678";
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json(account))
      .mockResolvedValueOnce(
        json({
          items: [
            {
              owner_ref: id,
              owner_subtype: "client_account",
              asset: "USDC",
              available: value,
              held: "0",
              total: value,
              updated_at: "2026-11-16T10:00:00Z",
            },
          ],
        }),
      );
    const result = await new Edge("https://edge.example/api", fetcher).balances(
      "token",
      human,
      id,
    );
    expect(result.items[0].available).toBe(value);
    expect(exactAmount(value, "en")).toBe(
      "999,999,999,999,999,999,999,999,999,999.123456789012345678",
    );
    expect(decimal.safeParse(100).success).toBe(false);
    expect(decimal.safeParse("1e8").success).toBe(false);
    expect(money.parse({ value: "100.00", currency: "USD" })).toEqual({
      value: "100.00",
      currency: "USD",
    });
  });
  it("does not treat enterprise or machine identities as customer login", async () => {
    for (const response of [
      {
        subject: id,
        subject_kind: "user",
        context: `enterprises/${id}`,
        capabilities: [],
      },
      {
        subject: id,
        subject_kind: "service",
        context: human.clientRef,
        capabilities: [],
      },
    ]) {
      await expect(
        new Edge("https://edge.example/api", async () => json(response)).human(
          "token",
        ),
      ).rejects.toMatchObject({ code: "client_context_required" });
    }
  });
  it("rejects context changes on refresh", async () => {
    const edge = new Edge("https://edge.example/api", async () =>
      json({
        subject: id,
        subject_kind: "user",
        context: `clients/${other}`,
        capabilities: [],
      }),
    );
    await expect(edge.human("token", human)).rejects.toMatchObject({
      status: 403,
    });
  });
  it.each([
    [401, "session_expired"],
    [403, "access_denied"],
    [429, "rate_limited"],
    [503, "upstream_unavailable"],
  ])("maps HTTP %s without leaking upstream messages", async (status, code) => {
    const edge = new Edge("https://edge.example/api", async () =>
      json({ secret: "not-for-browser" }, status as number),
    );
    await expect(edge.accounts("token", human)).rejects.toMatchObject({ code });
  });
  it("reports required Client verification without exposing upstream details", async () => {
    const edge = new Edge("https://edge.example/api", async () =>
      json({ code: "not_admissible", data: { reason: "CLIENT_NOT_VERIFIED" } }, 422),
    );
    await expect(edge.http.request("/funding-endpoints", decimal)).rejects
      .toMatchObject({ status: 422, code: "client_verification_required" });
  });
  it("uses family history with a scoped cursor, never a made-up operations route", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json(account))
      .mockResolvedValueOnce(json({ items: [], next_page_token: null }));
    await new Edge("https://edge.example/api", fetcher).history(
      "token",
      human,
      id,
      "deposits",
      "cursor",
    );
    expect(fetcher.mock.calls[1][0]).toBe(
      `https://edge.example/api/deposits?account_ref=client-accounts%2F${id}&page_size=20&page_token=cursor`,
    );
  });
  it("reads a settled transfer from the receiving account without a failure reason", async () => {
    const row = {
      id: other,
      family: "internal_transfer",
      account_ref: `client-accounts/${id}`,
      family_params: {
        source_ref: `client-accounts/${other}`,
        target_ref: `client-accounts/${id}`,
      },
      principal_amount: { value: "10", currency: "USDC" },
      status: "settled",
      settled_at: "2026-11-25T16:58:39.299Z",
      created_at: "2026-11-25T16:58:39.000Z",
    };
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json(account))
      .mockResolvedValueOnce(json({ items: [row], next_page_token: null }));
    const result = await new Edge("https://edge.example/api", fetcher).history(
      "human-token",
      human,
      id,
      "internal-transfers",
    );
    expect(result).toEqual({ items: [{ ...row, failure_reason: null }], next_page_token: null });
  });
  it.each([
    ["internal-transfers", "internal_transfer", other, id, true],
    ["internal-transfers", "internal_transfer", other, other, false],
    ["internal-transfers", "internal_transfer", id, id, false],
    ["internal-transfers", "conversion", other, id, false],
    ["conversions", "internal_transfer", other, id, false],
  ])(
    "checks incoming history relationship: %s/%s/%s/%s",
    async (family, rowFamily, source, target, allowed) => {
      const row = {
        id: other,
        family: rowFamily,
        account_ref: `client-accounts/${other}`,
        family_params: {
          source_ref: `client-accounts/${source}`,
          target_ref: `client-accounts/${target}`,
        },
        principal_amount: { value: "100", currency: "CHF" },
        status: "settled",
        created_at: "2026-11-17T00:00:00Z",
        failure_reason: null,
      };
      const fetcher = vi.fn()
        .mockResolvedValueOnce(json(account))
        .mockResolvedValueOnce(json({ items: [row], next_page_token: "next" }));
      const request = new Edge("https://edge.example/api", fetcher).history(
        "human-token",
        human,
        id,
        family as "internal-transfers" | "conversions",
      );
      if (allowed)
        expect(await request).toEqual({ items: [row], next_page_token: "next" });
      else await expect(request).rejects.toMatchObject({ status: 502 });
    },
  );
  it("uses a human assertion without a service credential", async () => {
    const fetcher = vi.fn(async () =>
      json({ access_token: "human", expires_in: 3600, token_type: "Bearer" }),
    );
    await new Edge("https://edge.example/api", fetcher).exchange(
      "assertion",
      `enterprises/${id}`,
    );
    const init = fetcher.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect(body.subject_token).toBe("assertion");
    expect(body.client_secret).toBeUndefined();
    expect(body.client_id).toBeUndefined();
  });
});
