import { z } from "zod";
import { validIban, bicPattern } from "../shared/validation.js";
import { decimal, money, uuid, operationPage } from "./schemas.js";
export const asset = z.string().regex(/^[A-Z0-9]{1,16}$/);
export const activeFiatAsset = z.object({ code: asset, kind: z.literal("fiat"), active: z.literal(true) });
export const displayCurrency = z.enum(["USD", "EUR"]);
const assetPrice = z.object({
  asset,
  price: decimal,
  change_24h: z.string().regex(/^-?(0|[1-9][0-9]{0,29})(\.[0-9]{1,18})?$/).nullable(),
});
export const assetPrices = z.object({
  quote_asset: displayCurrency,
  prices: z.array(assetPrice),
});
export const rail = z.enum(["fiat", "crypto"]);
export const fiatRail = z.enum([
  "sepa_credit_transfer",
  "faster_payments",
  "swift",
  "local_bank_transfer",
  "fedwire",
]);
const text = z.string().trim().min(1).max(256);
export const units = (value: string) => {
  const [i, f = ""] = decimal.parse(value).split(".");
  return BigInt(i) * 10n ** 18n + BigInt(f.padEnd(18, "0"));
};
export const positiveMoney = money
  .extend({ value: decimal.refine((v) => units(v) > 0n) })
  .strict();
export const cryptoWithdrawalAddress = z.object({
  address: text.refine((value) => !/\s/.test(value)),
  memo: z.string().max(256).nullable(),
}).strict();
const inlineDestination = cryptoWithdrawalAddress.extend({ network: text });
export const command = z.union([
  z
    .object({
      kind: z.literal("transfer"),
      amount: positiveMoney,
      target: uuid,
    })
    .strict(),
  z
    .object({ kind: z.literal("convert"), amount: positiveMoney, to: asset })
    .strict(),
  z
    .object({
      kind: z.literal("withdraw"),
      amount: positiveMoney,
      rail,
      destination: uuid,
    })
    .strict(),
  z.object({
    kind: z.literal("withdraw"),
    amount: positiveMoney,
    rail: z.literal("crypto"),
    inline_destination: inlineDestination,
  }).strict(),
]);
export const fees = z.object({
  total: money,
  components: z.array(
    z.object({
      type: z.string().optional(),
      kind: z.string().optional(),
      amount: money,
    }),
  ),
});
export const conversionPreview = z.object({
  from_amount: money,
  principal_amount: money,
  to_amount: money,
  fee_summary: fees,
  indicative_price: z.object({
    price: decimal,
    price_type: z.literal("indicative"),
    computed_at: z.string(),
  }),
  calculated_at: z.string(),
  expires_at: z.string().nullable(),
  binding: z.literal(false),
});
export const operation = operationPage.shape.items.element.extend({
  family_params: z
    .object({
      source_ref: z.string().optional(),
      target_ref: z.string().optional(),
    })
    .optional(),
  fee_summary: fees.nullable().optional(),
  target_amount: money.nullable().optional(),
  approval_ref: z
    .object({ approval_id: uuid, reason_code: z.string().nullable() })
    .nullable()
    .optional(),
});
export const network = z.object({
  code: text,
  display_name: text,
  active: z.boolean(),
  assets: z.array(asset),
});
export const pair = z.object({
  id: text,
  source_currency: asset,
  target_currency: asset,
  active: z.boolean(),
  min_source_amount: decimal,
  max_source_amount: decimal,
});
export const readiness = z.object({
  account_ref: z.string(),
  routes: z.array(
    z.object({
      rail: fiatRail,
      currency: asset,
      availability: z.enum(["available", "unavailable"]),
      attribution_mode: z.enum(["virtual_account", "payment_reference"]).nullish(),
      reasons: z.array(z.object({ source: z.string(), code: z.string() })),
    }),
  ),
});
const bankBase = {
  bank_address: z
    .object({
      lines: z.array(text).min(1).max(4),
      city: text,
      region: text.nullable(),
      postal_code: text.nullable(),
      country: z.string().regex(/^[A-Z]{2}$/),
    })
    .nullable()
    .optional(),
  account_holder_name: text,
  bank_name: text.nullable(),
  country: z.string().regex(/^[A-Z]{2}$/),
  bic: z.string().max(11).nullable(),
};
export const bank = z.discriminatedUnion("scheme", [
  z
    .object({
      scheme: z.literal("iban"),
      iban: z.string().regex(/^[A-Z]{2}[A-Z0-9]{13,32}$/),
      ...bankBase,
    })
    .strict(),
  z
    .object({
      scheme: z.literal("local_account"),
      account_number: text,
      account_type: z.enum(["checking", "savings"]).nullable().optional(),
      routing_codes: z
        .array(z.object({ type: text, value: text }).strict())
        .max(10),
      ...bankBase,
    })
    .strict(),
]);
export const cryptoRouting = z
  .object({
    asset,
    network: text,
    destination: z
      .object({ address: text, memo: z.string().max(256).nullable() })
      .strict(),
    label: z.string().max(120).nullable(),
  })
  .strict();
export const fiatRouting = z
  .object({
    fiat_rail: fiatRail,
    method: z.literal("bank_transfer"),
    currency: asset,
    beneficiary_name: text,
    bank_coordinates: bank,
    reference_hint: z.string().max(140).nullable(),
  })
  .strict();
export const destinationInput = z
  .discriminatedUnion("rail_class", [
    z
      .object({
        rail_class: z.literal("crypto"),
        crypto_routing: cryptoRouting,
      })
      .strict(),
    z
      .object({ rail_class: z.literal("fiat"), fiat_routing: fiatRouting })
      .strict(),
  ])
  .superRefine((value, ctx) => {
    if (value.rail_class === "crypto") {
      if (/\s/.test(value.crypto_routing.destination.address))
        ctx.addIssue({
          code: "custom",
          path: ["crypto_routing", "destination", "address"],
          message: "Address must not contain whitespace",
        });
      return;
    }
    const bank = value.fiat_routing.bank_coordinates;
    if (bank.scheme === "iban" && !validIban(bank.iban))
      ctx.addIssue({
        code: "custom",
        path: ["fiat_routing", "bank_coordinates", "iban"],
        message: "Invalid IBAN checksum",
      });
    if (bank.bic && !bicPattern.test(bank.bic))
      ctx.addIssue({
        code: "custom",
        path: ["fiat_routing", "bank_coordinates", "bic"],
        message: "Invalid BIC",
      });
  });
export const destination = z.object({
  id: uuid,
  rail_class: rail,
  status: z.string(),
  scope_ref: z.string(),
  crypto_routing: cryptoRouting.nullish(),
  fiat_routing: fiatRouting.nullish(),
  created_at: z.string(),
  updated_at: z.string(),
});
export const endpoint = z.object({
  id: uuid,
  rail_class: rail,
  status: z.string(),
  account_ref: z.string(),
  asset: asset.optional(),
  network: text.optional(),
  crypto_routing: z
    .object({
      asset,
      network: text,
      endpoint: z
        .object({ address: text, memo: z.string().nullable().optional() })
        .nullish(),
    })
    .nullish(),
  fiat_routing: z
    .object({
      asset,
      fiat_rail: fiatRail,
      attribution_mode: z.string().nullable().optional(),
      beneficiary_name: z.string().nullable().optional(),
      reference: z.string().nullable().optional(),
      bank_details: z.record(z.string(), z.unknown()).nullable().optional(),
    })
    .nullish(),
  failure: z
    .object({ code: z.string(), retryable: z.boolean() })
    .nullable()
    .nullish(),
});
export const endpointInput = z.discriminatedUnion("rail_class", [
  z
    .object({
      rail_class: z.literal("crypto"),
      routing: z.object({ asset, network: text }).strict(),
    })
    .strict(),
  z
    .object({
      rail_class: z.literal("fiat"),
      routing: z.object({ asset, fiat_rail: fiatRail }).strict(),
    })
    .strict(),
]);
export const fiatDepositInstructionInput = z.object({
  asset,
  fiat_rail: fiatRail,
}).strict();
export const fiatDepositInstruction = z.object({
  id: uuid,
  rail_class: z.literal("fiat"),
  account_ref: z.string(),
  expires_at: z.iso.datetime().nullish(),
  fiat_routing: z.object({
    asset,
    fiat_rail: fiatRail,
    reference: z.string().nullish(),
    bank_details: z.record(z.string(), z.unknown()).nullish(),
  }),
});
export const page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_page_token: z.string().nullable() });
