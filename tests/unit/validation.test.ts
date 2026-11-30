import { describe, it, expect } from "vitest";
import {
  decimalUnits,
  validIban,
  bicPattern,
} from "../../shared/validation.js";
import { destinationInput } from "../../backend/wallet-schemas.js";
describe("form validation primitives", () => {
  it("retains financial precision above Number.MAX_SAFE_INTEGER", () => {
    expect(
      decimalUnits("9007199254740993.000000000000000001")! -
        decimalUnits("9007199254740993")!,
    ).toBe(1n);
  });
  it.each([
    "-1",
    "1e3",
    "NaN",
    "Infinity",
    "1.0000000000000000001",
    "",
    "1,2.3",
    "01",
  ])("rejects malformed money %s", (v) => expect(decimalUnits(v)).toBeNull());
  it("checks IBAN check digits without floating point", () => {
    expect(validIban("DE89370400440532013000")).toBe(true);
    expect(validIban("GB82WEST12345698765432")).toBe(true);
    expect(validIban("DE88370400440532013000")).toBe(false);
    expect(validIban("not-an-iban")).toBe(false);
  });
  it("requires correctly structured BIC codes", () => {
    expect(bicPattern.test("DEUTDEFF")).toBe(true);
    expect(bicPattern.test("DEUTDEFF500")).toBe(true);
    expect(bicPattern.test("12345678")).toBe(false);
  });
  it("rejects bad bank details on the BFF as well as in the form", () => {
    const input = {
      rail_class: "fiat",
      fiat_routing: {
        fiat_rail: "sepa_credit_transfer",
        method: "bank_transfer",
        currency: "EUR",
        beneficiary_name: "Fixture",
        reference_hint: null,
        bank_coordinates: {
          scheme: "iban",
          iban: "DE88370400440532013000",
          bic: "DEUTDEFF",
          account_holder_name: "Fixture",
          bank_name: null,
          country: "DE",
        },
      },
    };
    expect(destinationInput.safeParse(input).success).toBe(false);
    input.fiat_routing.bank_coordinates.iban = "DE89370400440532013000";
    expect(destinationInput.safeParse(input).success).toBe(true);
  });
  it("rejects whitespace in crypto addresses before upstream submission", () => {
    expect(
      destinationInput.safeParse({
        rail_class: "crypto",
        crypto_routing: {
          asset: "ETH",
          network: "ethereum",
          destination: { address: "0x abc", memo: null },
          label: null,
        },
      }).success,
    ).toBe(false);
  });
});
