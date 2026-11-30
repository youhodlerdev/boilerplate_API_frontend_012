import type { TFunction } from "i18next";

export function describeDateRange(start: string, end: string, language: string, t: TFunction) {
  const dateFormat = new Intl.DateTimeFormat(language === "es" ? "es" : "en-GB", {
    day: "numeric", month: "short", year: "numeric",
  });
  const from = start ? new Date(`${start}T00:00:00`) : undefined;
  const to = end ? new Date(`${end}T00:00:00`) : undefined;
  const label = from && to ? dateFormat.formatRange(from, to)
    : from ? t("From {{date}}", { date: dateFormat.format(from) })
    : to ? t("Until {{date}}", { date: dateFormat.format(to) }) : t("Any date");
  return { from, to, dateFormat, label };
}
