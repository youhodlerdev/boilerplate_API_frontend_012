import { expect, it } from "vitest";
import i18n, { resources, languages, preferredLanguage } from "../../frontend/src/i18n";
import { messages } from "../../frontend/src/locales/messages";
import { exactAmount } from "../../frontend/src/api";

it("provides complete nonempty translations without duplicate keys", () => {
  expect(new Set(messages.map((row) => row[0])).size).toBe(messages.length);
  expect(Object.keys(resources.es.translation)).toEqual(
    Object.keys(resources.en.translation),
  );
  for (const row of messages)
    expect(row.every((value) => value.trim().length > 0)).toBe(true);
});
it("changes labels, greetings and auth errors across both supported locales", () => {
  for (const [language, signIn] of [
    ["en", "Sign in"],
    ["es", "Iniciar sesión"],
  ]) {
    expect(i18n.getFixedT(language)("Sign in")).toBe(signIn);
    expect(
      i18n.getFixedT(language)("Hello, {{name}}", { name: "Alex" }),
    ).toContain("Alex");
    expect(
      i18n.getFixedT(language)("Your session has ended. Sign in again."),
    ).not.toContain("{{");
  }
});
it("formats money in the selected locale without converting the value to floating point", () => {
  const value = "12345678901234567890.123456789012345678";
  expect(exactAmount(value, "en")).toBe(
    "12,345,678,901,234,567,890.123456789012345678",
  );
  expect(exactAmount(value, "es")).toBe(
    "12.345.678.901.234.567.890,123456789012345678",
  );

});

it("defaults to English and migrates saved Russian or unsupported preferences", () => {
  expect(languages).toEqual(["en", "es"]);
  expect(Object.keys(resources)).toEqual(["en", "es"]);
  for (const saved of [null, "ru", "fr", "", "en"]) expect(preferredLanguage(saved)).toBe("en");
  expect(preferredLanguage("es")).toBe("es");
  expect(i18n.options.fallbackLng).toEqual(["en"]);
  expect(JSON.stringify(resources)).not.toMatch(/[\u0400-\u04ff]/);
});
