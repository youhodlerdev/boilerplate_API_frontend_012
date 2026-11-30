import { z } from "zod";

export const agreementCode = z.string().regex(/^[a-z][a-z0-9_]{2,63}$/);
export const agreementTrigger = z.enum(["onboarding", "post_verification", "payment_account_cvu"]);
export const agreementVersion = z.string().regex(/^\d{4}-\d{2}-\d{2}(\.\d+)?$/);
export const agreementLocale = z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/);
export const agreementRef = z.strictObject({ code: agreementCode, version: agreementVersion });
export const agreementAcceptance = z.strictObject({ document: agreementRef, locale: agreementLocale });

const agreementDocument = agreementRef.extend({
  locale: agreementLocale,
  title: z.string().min(1),
  content: z.string().min(1),
});

export const agreementsChallenge = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("clear") }),
  z.strictObject({
    type: z.literal("terms_and_conditions"),
    trigger: agreementTrigger,
    document: agreementDocument,
  }),
]);
export const twoFactorCode = z.string().regex(/^\d{6}$/);
export type AgreementsChallenge = z.output<typeof agreementsChallenge>;
export type AgreementDocument = z.output<typeof agreementDocument>;
export type AgreementAcceptance = z.output<typeof agreementAcceptance>;
