import { Eye, EyeOff } from "lucide-react";
import { observer } from "mobx-react-lite";
import { forwardRef, useId, useMemo, useState, type InputHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { registrationCountryOptions } from "../../registrationCountries";
import { SearchSelect, type SearchSelectProps } from "../../SearchSelect";
import type { FormField } from "./FormBase";

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "name" | "value" | "onChange" | "onBlur" | "onFocus" | "id">;

/**
 * Text input with its label, an optional hint and the field error. Keeps the label-wrapped
 * markup of the previous forms, so existing styles and accessible names stay the same.
 */
export const TextField = observer(forwardRef<HTMLInputElement, {
  field: FormField;
  hint?: string;
  /** Class for the wrapping label, for layouts that place the field in a grid. */
  labelClassName?: string;
} & InputProps>(
  function TextField({ field, hint, labelClassName, ...props }, ref) {
  const { t } = useTranslation();
  const id = useId();
  const bound = field.bind();
  const label = t(field.label);
  const error = field.error;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <label className={labelClassName}>
      {label}
      <input
        {...props}
        ref={ref}
        name={field.name}
        value={String(bound.value ?? "")}
        onChange={bound.onChange}
        onBlur={bound.onBlur}
        onFocus={bound.onFocus}
        aria-label={label}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
      />
      {hint && !error && <span className="field-hint" id={`${id}-hint`}>{hint}</span>}
      {error && <span className="field-error" id={`${id}-error`} role="alert">{t(error)}</span>}
    </label>
  );
}));

/** Password input with a show/hide toggle, an optional hint and the field error. */
export const PasswordField = observer(function PasswordField({ field, hint, toggleLabel = "Show password", ...props }: {
  field: FormField;
  hint?: string;
  toggleLabel?: string;
} & InputProps) {
  const { t } = useTranslation();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const bound = field.bind();
  const error = field.error;
  return (
    <div className="password-field">
      <label htmlFor={id}>{t(field.label)}</label>
      <div className="password-control">
        <input
          {...props}
          id={id}
          name={field.name}
          type={visible ? "text" : "password"}
          data-password=""
          autoCapitalize="none"
          spellCheck={false}
          value={String(bound.value ?? "")}
          onChange={bound.onChange}
          onBlur={bound.onBlur}
          onFocus={bound.onFocus}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
        <button type="button" aria-label={t(toggleLabel)} aria-controls={id} aria-pressed={visible}
          onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {hint && !error && <span className="field-hint" id={`${id}-hint`}>{hint}</span>}
      {error && <span className="field-error" id={`${id}-error`} role="alert">{t(error)}</span>}
    </div>
  );
});

type PickerProps = Omit<SearchSelectProps, "value" | "onSelect" | "label" | "name" | "invalid" | "describedBy" | "labelledBy" | "id">;

/** Searchable select bound to a field; a choice clears a shown error at once. */
export const PickerField = observer(function PickerField({ field, label, onChoose, ...props }: {
  field: FormField;
  /** Overrides the field's label, already translated. */
  label?: string;
  onChoose?: (value: string) => void;
} & PickerProps) {
  const { t } = useTranslation();
  const id = useId();
  const text = label ?? t(field.label);
  const error = field.error;
  return (
    <div className="validated-picker">
      <span id={`${id}-label`}>{text}</span>
      <SearchSelect
        {...props}
        id={id}
        label={text}
        labelledBy={`${id}-label`}
        name={field.name}
        value={String(field.value ?? "")}
        invalid={Boolean(error)}
        describedBy={error ? `${id}-error` : undefined}
        onSelect={(value) => {
          field.set(value);
          if (error) void field.validate({ showErrors: true });
          onChoose?.(value);
        }}
      />
      {error && <span className="field-error" id={`${id}-error`} role="alert">{t(error)}</span>}
    </div>
  );
});

/** Country of registration picker over the shared country catalog. */
export const CountryField = observer(function CountryField({ field, label, onChoose }: {
  field: FormField;
  label?: string;
  onChoose?: (value: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const countries = useMemo(() => registrationCountryOptions(language), [language]);
  return (
    <PickerField field={field} label={label} options={countries} placeholder={t("Select a country")}
      searchLabel={t("Search by country or code")} searchPlaceholder={t("Search by country or code")} required
      onChoose={onChoose} />
  );
});
