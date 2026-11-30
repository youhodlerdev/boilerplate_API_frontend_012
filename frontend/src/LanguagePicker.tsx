import { Globe2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SearchSelect } from "./SearchSelect";

const languages = [
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
];

export function LanguagePicker() {
  const { t, i18n } = useTranslation();
  return (
    <SearchSelect
      className="search-select--language"
      label={t("Interface language")}
      icon={<Globe2 size={17} aria-hidden="true" />}
      options={languages}
      value={i18n.resolvedLanguage ?? "en"}
      onSelect={(language) => void i18n.changeLanguage(language)}
      placeholder="English"
    />
  );
}
