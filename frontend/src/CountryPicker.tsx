import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ValidatedPicker } from "./FormValidation";
import { registrationCountryOptions } from "./registrationCountries";

export function CountryPicker({ value, onSelect, label }: {
  value: string;
  onSelect: (country: string) => void;
  label?: string;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const countries = useMemo(() => registrationCountryOptions(language), [language]);

  return <ValidatedPicker
    name="country"
    label={label ?? t("Country")}
    placeholder={t("Select a country")}
    searchLabel={t("Search by country or code")}
    searchPlaceholder={t("Search by country or code")}
    options={countries}
    value={value}
    onSelect={onSelect}
    required
  />;
}
