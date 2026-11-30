import { agreementLocale, agreementRef, agreementTrigger } from "../shared/challenges.js";
import { z } from "zod";
export const uuid = z.uuid();
export const clientRef = z.string().regex(/^clients\/[0-9a-f-]{36}$/i);
export const decimal = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,29})(\.[0-9]{1,18})?$/);
export const money = z.object({
  value: decimal,
  currency: z.string().regex(/^[A-Z0-9]{1,16}$/),
});
export const pageToken = z.string().min(1).max(4096).optional();
export const account = z.object({
  id: uuid,
  scope_ref: clientRef,
  resource: z.literal("client_account"),
  display_name: z.string().optional(),
  status: z.enum(["active", "suspended", "closed"]),
});
export const accountPage = z.object({
  items: z.array(account),
  next_page_token: z.string().nullable(),
});
export const balances = z.object({
  items: z.array(
    z.object({
      owner_ref: z.string(),
      owner_subtype: z.literal("client_account"),
      asset: z.string(),
      available: decimal,
      held: decimal,
      total: decimal,
      updated_at: z.iso.datetime(),
    }),
  ),
});
export const accessContext = z.object({
  subject: uuid,
  subject_kind: z.enum(["user", "service", "system"]),
  context: z.string().nullable(),
  capabilities: z.array(z.string()),
});
export const profile = z.object({
  principal: z.object({
    id: uuid,
    kind: z.enum(["user", "service", "system"]),
    display_name: z.string().nullable(),
    email: z.string().nullable(),
  }),
  workspace: z
    .object({ ref: z.string(), display_name: z.string().nullable() })
    .nullable(),
});
export const clientVerification = z.object({
  id: uuid,
  resource: z.literal("client"),
  status: z.enum(["active", "suspended", "closed"]),
  kyc_stage: z.literal("verified").nullable(),
  kyb_stage: z.enum(["form_k_ready", "verified"]).nullable(),
  kyb_state: z.enum([
    "not_started", "in_progress", "submitted", "in_review",
    "resubmission_required", "form_k_ready", "verified", "rejected",
  ]).nullable(),
});
export const ownVerificationStatus = z.object({
  status: clientVerification.shape.kyb_state.unwrap(),
  can_open_session: z.boolean(),
});
export const operationPage = z.object({
  items: z.array(
    z.object({
      id: uuid,
      family: z.string(),
      account_ref: z.string(),
      family_params: z
        .object({
          source_ref: z.string().optional(),
          target_ref: z.string().optional(),
        })
        .nullable()
        .optional(),
      principal_amount: money,
      target_currency: z.string().nullish(),
      target_amount: money.nullish(),
      ledger_posted_target_amount: money.nullish(),
      settled_at: z.iso.datetime().nullish(),
      posted_at: z.iso.datetime().nullish(),
      status: z.enum([
        "requested",
        "admissible",
        "executing",
        "pending_approval",
        "pending_admission",
        "pending_compliance",
        "executed",
        "settled",
        "ledger_visible",
        "failed",
        "cancelled",
        "partially_settled",
      ]),
      created_at: z.iso.datetime(),
      failure_reason: z.string().nullable().default(null),
    }),
  ),
  next_page_token: z.string().nullable(),
});
export const tokenResponse = z
  .object({
    access_token: z.string().min(1),
    token_type: z.literal("Bearer"),
    expires_in: z.number().int().positive(),
    refresh_token: z.string().min(1).optional(),
    session_expires_in: z.number().int().positive().optional(),
  })
  .refine((x) => Boolean(x.refresh_token) === Boolean(x.session_expires_in));
export const families = z.enum([
  "deposits",
  "withdrawals",
  "conversions",
  "internal-transfers",
]);

const legalDocumentMetadata = z.object({ ...agreementRef.shape, locale: agreementLocale });
export const legalRequirements = z.object({ items: z.array(z.object({
  trigger: agreementTrigger, state: z.enum(["pending", "accepted"]), blocking: z.boolean(),
  display_order: z.number().int().nonnegative(), document: legalDocumentMetadata,
})) });
export const legalDocument = legalDocumentMetadata.extend({ title: z.string().min(1), content_format: z.literal("markdown"), content: z.string().min(1) });
export const legalAcceptances = z.object({ items: z.array(z.object({
  ...agreementRef.shape,
  subject_ref: z.string(), scope_ref: z.string().nullable(), locale: agreementLocale,
})) });
