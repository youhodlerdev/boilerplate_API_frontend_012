import { createHash, randomUUID } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import type pg from "pg";
import { z } from "zod";
import { type Edge, verificationStatus } from "./edge.js";
import { companyLegalForms } from "../shared/verification.js";
import { ApiError } from "./errors.js";
import { accessContext, clientVerification, uuid } from "./schemas.js";

const deliverySeconds = 30 * 60;
const providerLink = z.string().max(2048).regex(
  /^https:\/\/in\.sumsub\.com\/websdk\/p\/[A-Za-z0-9_-]+$/,
);
const clientDetails = clientVerification.extend({ scope_ref: z.string() });
const issuedSession = z.object({
  external_user_id: z.string(),
  verification_link: providerLink,
});
const startVerificationInput = z.object({
  applicant_type: z.enum(["individual", "company"]),
  country: z.string().regex(/^[A-Z]{2}$/),
  legal_form: z.enum(companyLegalForms).optional(),
}).strict();
export const selfVerificationRequest = z.union([startVerificationInput, z.strictObject({})]);
export const selfVerificationLink = z.object({ verification_link: providerLink });

export async function requestOwnVerification(
  edge: Edge,
  token: string,
  input: z.infer<typeof selfVerificationRequest>,
) {
  try {
    return await edge.http.request("/kyc/me/sessions", selfVerificationLink, {
      token, method: "POST", body: input,
    });
  } catch (error) {
    // An Edge without session resume rejects the empty request as invalid; collect applicant details instead.
    if (!("applicant_type" in input) && error instanceof ApiError && error.code === "upstream_rejected")
      throw new ApiError(404, "verification_not_started", "No verification session has started yet");
    throw error;
  }
}
export const issueVerificationInput = startVerificationInput.extend({
  client_id: uuid,
  retry_pending: z.literal(true).optional(),
}).strict();
type IssueInput = z.infer<typeof issueVerificationInput>;

export function canOpenVerificationLink(status: ReturnType<typeof verificationStatus>) {
  // A submitted company case can still need associated parties to complete Sumsub checks.
  return !["verified", "in_review"].includes(status);
}

type LinkRow = { encrypted_link: string; expires_at: Date };
export class VerificationLinks {
  private readonly key: Buffer;
  private readonly enterprise: string;

  constructor(
    private readonly pool: pg.Pool,
    private readonly edge: Edge,
    enterprise: string,
    secret: string,
  ) {
    this.enterprise = enterprise.toLowerCase();
    this.key = createHash("sha256").update(`wallet-verification-link:v1:${secret}`).digest();
  }

  async issue(token: string, input: IssueInput) {
    const { client_id: id, retry_pending, ...body } = input;
    const clientRef = `clients/${id.toLowerCase()}`;
    const operator = await this.edge.http.request("/me/capabilities", accessContext, { token });
    if (operator.subject_kind === "system" || operator.context?.toLowerCase() !== this.enterprise ||
        !operator.capabilities.includes("kyc.verify"))
      throw new ApiError(403, "access_denied", "Enterprise verification permission is required");
    const client = await this.edge.http.request(`/clients/${id}`, clientDetails, { token });
    if (client.id.toLowerCase() !== id.toLowerCase() || client.scope_ref.toLowerCase() !== this.enterprise)
      throw new ApiError(404, "resource_not_found", "Client is unavailable");
    if (!canOpenVerificationLink(verificationStatus(client)))
      throw new ApiError(409, "verification_link_not_required", "The Client is verified or its case is under review");

    const attempt = randomUUID();
    const reserved = await this.pool.query(`
      INSERT INTO wallet_verification_links (enterprise_ref, client_ref, issued_by, attempt_id)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (enterprise_ref, client_ref) DO UPDATE
        SET issued_by = $3, attempt_id = $4, attempted_at = NOW(),
            encrypted_link = NULL, expires_at = NULL
      WHERE wallet_verification_links.expires_at <= NOW()
        OR ($5 AND wallet_verification_links.encrypted_link IS NULL
               AND wallet_verification_links.attempted_at <= NOW() - interval '1 minute')
      RETURNING attempt_id`, [this.enterprise, clientRef, operator.subject, attempt, retry_pending === true]);
    if (!reserved.rowCount) {
      const existing = await this.find(clientRef);
      if (existing) return { state: "already_published", expiresAt: existing.expires_at.toISOString() };
      throw new ApiError(409, "verification_issue_pending", "Reconcile the previous attempt in Sandbox before retrying");
    }

    let issued: z.infer<typeof issuedSession>;
    try {
      issued = await this.edge.http.request(`/kyc/clients/${id}/sessions`, issuedSession, {
        token, method: "POST", body,
      });
    } catch (error) {
      // An ambiguous response might have created a provider session. Preserve its reservation.
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        await this.pool.query(`
          DELETE FROM wallet_verification_links
          WHERE enterprise_ref = $1 AND client_ref = $2 AND attempt_id = $3`,
        [this.enterprise, clientRef, attempt]);
      }
      throw error;
    }
    if (issued.external_user_id.toLowerCase() !== clientRef)
      throw new ApiError(502, "invalid_upstream_response", "Verification subject mismatch");

    const expiry = Math.floor(Date.now() / 1000) + deliverySeconds;
    const expiresAt = new Date(expiry * 1000);
    const encrypted = await new EncryptJWT({ url: issued.verification_link })
      .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
      .setSubject(`${this.enterprise}:${clientRef}`)
      .setExpirationTime(expiry)
      .encrypt(this.key);
    const published = await this.pool.query(`
      UPDATE wallet_verification_links SET encrypted_link = $4, expires_at = $5
      WHERE enterprise_ref = $1 AND client_ref = $2 AND attempt_id = $3`,
    [this.enterprise, clientRef, attempt, encrypted, expiresAt]);
    if (!published.rowCount)
      throw new ApiError(409, "verification_issue_pending", "Reconcile the verification link in Sandbox");
    return { state: "published", expiresAt: expiresAt.toISOString() };
  }

  private async find(clientRef: string) {
    const { rows } = await this.pool.query<LinkRow>(`
      SELECT encrypted_link, expires_at FROM wallet_verification_links
      WHERE enterprise_ref = $1 AND client_ref = $2 AND expires_at > NOW()`,
    [this.enterprise, clientRef.toLowerCase()]);
    return rows[0];
  }

  async available(clientRef: string) {
    return Boolean(await this.find(clientRef));
  }

  async open(clientRef: string) {
    const record = await this.find(clientRef);
    if (!record) return null;
    try {
      const { payload } = await jwtDecrypt(record.encrypted_link, this.key, {
        subject: `${this.enterprise}:${clientRef.toLowerCase()}`,
        keyManagementAlgorithms: ["dir"],
        contentEncryptionAlgorithms: ["A256GCM"],
      });
      return providerLink.parse(payload.url);
    } catch {
      return null;
    }
  }
}
