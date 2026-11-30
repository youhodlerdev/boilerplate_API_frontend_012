import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { messages } from "./locales/messages";
export const languages = ["en", "es"] as const;
export const resources = Object.fromEntries(
  languages.map((language, index) => [
    language,
    {
      translation: Object.fromEntries(
        messages.map((row) => [row[0], row[index + 1]]),
      ),
    },
  ]),
);
export function preferredLanguage(saved: string | null) {
  return saved === "es" ? "es" : "en";
}
function savedLanguage() {
  try {
    return preferredLanguage(localStorage.getItem("projectspodone.language"));
  } catch {
    return "en";
  }
}
void i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: savedLanguage(),
    fallbackLng: "en",
    supportedLngs: [...languages],
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
    initAsync: false,
  });
function syncLanguage(language: string) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = language;
  const title = i18n.t("MoliPagos — Wallet");
  const description = i18n.t("Your MoliPagos wallet. View balances, exchange currencies, transfer funds and manage recipients in one workspace.");
  document.title = title;
  for (const selector of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) {
    document.querySelector(selector)?.setAttribute("content", description);
  }
  for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) {
    document.querySelector(selector)?.setAttribute("content", title);
  }
  document.querySelector('meta[property="og:locale"]')?.setAttribute("content", language === "es" ? "es_ES" : "en_US");
  document.querySelector('meta[property="og:locale:alternate"]')?.setAttribute("content", language === "es" ? "en_US" : "es_ES");
  try {
    localStorage.setItem("projectspodone.language", language);
  } catch {
    /* Preferences are optional. */
  }
}
i18n.on("languageChanged", syncLanguage);
syncLanguage(i18n.language);
export default i18n;
