import { createHash } from "node:crypto";
import { z } from "zod";
import {
  agreementsChallenge, type AgreementAcceptance, type AgreementsChallenge,
} from "../shared/challenges.js";
import type { AuthRecord } from "./auth.js";
import type { Edge } from "./edge.js";
import { legalRequirements, legalDocument, legalAcceptances } from "./schemas.js";
import { ApiError } from "./errors.js";

const entryTriggers = ["onboarding", "post_verification"] as const;
const cvuTriggers = ["payment_account_cvu"] as const;
export const agreementScope = z.enum(["wallet", "cvu"]).default("wallet");
type Scope = z.output<typeof agreementScope>;
async function pendingGate(edge: Edge, record: AuthRecord, scope: Scope, locale?: string) {
  const triggers = scope === "cvu" ? cvuTriggers : entryTriggers;
  const query = new URLSearchParams({ pending_only: "true" });
  if (scope === "cvu") query.set("trigger", cvuTriggers[0]);
  if (locale) query.set("locale", locale);
  const { items } = await edge.http.request(`/legal/requirements?${query}`, legalRequirements, { token: record.accessToken });
  for (const gate of triggers) {
    const first = items.filter(item => item.trigger === gate && item.state === "pending" && item.blocking)
      .sort((a, b) => a.display_order - b.display_order)[0];
    if (first) return { gate, ref: first.document };
  }
  return null;
}

export async function readAgreements(edge: Edge, record: AuthRecord, scope: Scope, locale: string): Promise<AgreementsChallenge> {
  const current = await pendingGate(edge, record, scope, locale);
  if (!current) return { type: "clear" };
  // One document at a time ties consent to the language and exact revision displayed.
  const { ref } = current;
  const query = new URLSearchParams({ version: ref.version, locale: ref.locale });
  const result = await edge.http.request(`/legal/documents/${ref.code}?${query}`, legalDocument, { token: record.accessToken });
  if (result.code !== ref.code || result.version !== ref.version || result.locale !== ref.locale)
    throw new ApiError(502, "invalid_upstream_response", "Agreement revision or language mismatch");
  const { code, version, title, content } = result;
  return agreementsChallenge.parse({
    type: "terms_and_conditions", trigger: current.gate,
    document: { code, version, title, content, locale: result.locale },
  });
}

export async function requireAgreements(edge: Edge, record: AuthRecord, scope: Scope) {
  if (await pendingGate(edge, record, scope))
    throw new ApiError(428, scope === "cvu" ? "cvu_agreement_required" : "agreement_required", "Agreement acceptance is required");
}

export async function acceptAgreement(edge: Edge, record: AuthRecord, { document: ref, locale }: AgreementAcceptance) {
  const key = createHash("sha256")
    .update(JSON.stringify([record.subject, record.clientRef, ref.code, ref.version, locale]))
    .digest("hex");
  const { items } = await edge.http.request("/legal/acceptances", legalAcceptances, {
    token: record.accessToken, method: "POST", headers: { "Idempotency-Key": key },
    body: { documents: [ref], locale },
  });
  if (items.length !== 1 || !items.every(item => item.code === ref.code && item.version === ref.version &&
      item.locale === locale && item.subject_ref === `users/${record.subject}` &&
      (item.scope_ref === record.clientRef || item.scope_ref === null)))
    throw new ApiError(502, "invalid_upstream_response", "Agreement acceptance mismatch");
}

export async function submitAgreement(edge: Edge, record: AuthRecord, scope: Scope, preferredLocale: string, input: AgreementAcceptance) {
  const { locale, document: ref } = input;
  const pending = await pendingGate(edge, record, scope, preferredLocale);
  if (pending?.ref.code === ref.code && pending.ref.version === ref.version && pending.ref.locale === locale) {
    try {
      await acceptAgreement(edge, record, input);
    } catch (error) {
      // A publication between the check and the write supersedes the dialog. Never accept its replacement implicitly.
      if (!(error instanceof ApiError) || ![400, 409].includes(error.status)) throw error;
      const latest = await readAgreements(edge, record, scope, preferredLocale);
      if (latest.type === "terms_and_conditions" && latest.document.code === ref.code && latest.document.version === ref.version)
        throw error;
      return latest;
    }
  }
  return readAgreements(edge, record, scope, preferredLocale);
}
