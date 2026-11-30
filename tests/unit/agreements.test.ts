import { describe, expect, it, vi } from "vitest";
import * as FrondTest from "@frondruntime/core/testing";
import type { AuthRecord } from "../../backend/auth";
import { readAgreements, requireAgreements, submitAgreement } from "../../backend/agreements";
import { Edge } from "../../backend/edge";
import { WalletAgreements } from "../../frontend/src/data/challenges";
import { createWalletClientStub, signedInSessionOverride } from "../../frontend/src/data/testing";

const principal = "11111111-1111-4111-8111-111111111111";
const record = { subject: principal, clientRef: `clients/${principal}`, accessToken: "human-token" } as AuthRecord;
const document = { code: "wallet_terms", version: "2026-11-25.2", locale: "es-AR", title: "Wallet terms", content: "# Terms" };
const input = { document: { code: document.code, version: document.version }, locale: document.locale };
const challenge = { type: "terms_and_conditions", trigger: "onboarding", document } as const;
const requirement = (trigger: string, version = document.version) => ({
  trigger, display_order: 0, blocking: true, state: "pending", document: { ...document, version },
});
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

describe("legal agreements", () => {
  it("checks entry before post-verification and fetches the exact revision and fallback language", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json({ items: [requirement("payment_account_cvu"), requirement("post_verification"), requirement("onboarding")] }))
      .mockResolvedValueOnce(json({ ...document, content_format: "markdown" }));
    const edge = new Edge("https://edge.example/api", fetch);
    await expect(readAgreements(edge, record, "wallet", "en")).resolves.toEqual(challenge);
    expect(fetch.mock.calls.map(call => call[0])).toEqual([
      "https://edge.example/api/legal/requirements?pending_only=true&locale=en",
      "https://edge.example/api/legal/documents/wallet_terms?version=2026-11-25.2&locale=es-AR",
    ]);
    expect(fetch.mock.calls[1][1]?.headers).toMatchObject({ authorization: "Bearer human-token" });
  });

  it("requires CVU terms only in the CVU workflow", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json({ items: [requirement("payment_account_cvu")] }));
    const edge = new Edge("https://edge.example/api", fetch);
    await expect(requireAgreements(edge, record, "wallet")).resolves.toBeUndefined();
    await expect(requireAgreements(edge, record, "cvu")).rejects.toMatchObject({ code: "cvu_agreement_required" });
  });

  it("records the exact displayed language, then reads back progress for the selected language", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json({ items: [requirement("onboarding")] }))
      .mockResolvedValueOnce(json({ items: [{ ...input.document, accepted_at: "2026-11-25T10:00:00Z", locale: input.locale, subject_ref: `users/${principal}`, scope_ref: record.clientRef }] }, 201))
      .mockResolvedValueOnce(json({ items: [] }));
    await expect(submitAgreement(new Edge("https://edge.example/api", fetch), record, "wallet", "en", input)).resolves.toEqual({ type: "clear" });
    expect(fetch.mock.calls[1]).toMatchObject([
      "https://edge.example/api/legal/acceptances",
      { method: "POST", body: JSON.stringify({ documents: [input.document], locale: input.locale }),
        headers: { authorization: "Bearer human-token", "Idempotency-Key": expect.stringMatching(/^[a-f0-9]{64}$/) } },
    ]);
    expect(fetch.mock.calls[2][0]).toContain("locale=en");
  });

  it("never accepts replacement text when the displayed revision is superseded", async () => {
    const newer = { ...document, version: "2026-11-25.3" };
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json({ items: [requirement("onboarding")] }))
      .mockResolvedValueOnce(json({ code: "invalid_request" }, 400))
      .mockResolvedValueOnce(json({ items: [requirement("onboarding", newer.version)] }))
      .mockResolvedValueOnce(json({ ...newer, content_format: "markdown" }));
    await expect(submitAgreement(new Edge("https://edge.example/api", fetch), record, "wallet", "en", input))
      .resolves.toEqual({ ...challenge, document: newer });
    expect(fetch.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1);
  });

  it("commits the next challenge in Frond and ignores submissions for a previous revision", async () => {
    const next = { ...challenge, document: { ...document, version: "2026-11-25.3" } };
    const api = createWalletClientStub({
      "GET /agreements?scope=wallet&locale=en": challenge,
      "POST /agreements/accept?scope=wallet&locale=en": next,
    });
    const harness = FrondTest.createFrondTestHarness({ specOverrides: [api.override, signedInSessionOverride()] });
    try {
      const agreements = await harness.startNode(WalletAgreements, { scope: "wallet", locale: "en" });
      await agreements.actions.accept(input);
      expect(agreements.result).toEqual(next);
      await agreements.actions.accept(input);
      expect(api.calls.filter(call => call.method === "POST")).toEqual([
        expect.objectContaining({ path: "/agreements/accept?scope=wallet&locale=en", body: input, csrf: "csrf-test" }),
      ]);
    } finally {
      await harness.teardown();
    }
  });
});
