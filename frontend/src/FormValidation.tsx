import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useId,
  useState,
  type FormHTMLAttributes,
  type ComponentPropsWithRef,
  type LabelHTMLAttributes,
  type ReactElement,
} from "react";
import { Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { bicPattern, decimalUnits, validIban } from "../../shared/validation";
import { SearchSelect, type SearchSelectProps } from "./SearchSelect";
import "./validation.css";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export function fieldError(field: Control): string {
  const password = field.type === "password" || field.hasAttribute("data-password");
  const value = password ? field.value : field.value.trim();
  if (field.disabled) return "";
  if (field.required && !value) return "This field is required.";
  if (
    field.name === "routingValue" &&
    !value &&
    (
      field.form?.elements.namedItem("routingType") as Control | null
    )?.value.trim()
  )
    return "Enter the routing code.";
  if (
    field.name === "routingType" &&
    !value &&
    (
      field.form?.elements.namedItem("routingValue") as Control | null
    )?.value.trim()
  )
    return "Enter the routing code type.";
  if (!value) return "";
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    return "Enter a valid email address.";
  if (
    field instanceof HTMLInputElement ||
    field instanceof HTMLTextAreaElement
  ) {
    if (field.minLength > 0 && value.length < field.minLength)
      return password ? "Use at least 8 characters." : "Use at least 3 characters.";
    if (field.maxLength > 0 && value.length > field.maxLength)
      return "This value is too long.";
  }
  if (field.dataset.validate === "password-confirm" &&
      value !== (field.form?.elements.namedItem("password") as HTMLInputElement | null)?.value)
    return "Passwords do not match.";
  if (field.dataset.validate === "amount") {
    const units = decimalUnits(value.replace(",", "."));
    if (units === null || units <= 0n)
      return "Enter an amount greater than zero, with up to 18 decimal places.";
    const available = decimalUnits(field.dataset.available || "");
    if (available !== null && units > available)
      return "Insufficient available funds.";
    const min = decimalUnits(field.dataset.minimum || ""),
      max = decimalUnits(field.dataset.maximum || "");
    if (min !== null && units < min)
      return "The amount is below the exchange minimum.";
    if (max !== null && units > max) return "The amount exceeds the exchange limit.";
  }
  if (
    field.dataset.validate === "iban" &&
    !validIban(value.replace(/\s/g, "").toUpperCase())
  )
    return "Check the IBAN format and check digits.";
  if (field.dataset.validate === "bic" && !bicPattern.test(value.toUpperCase()))
    return "BIC / SWIFT must contain 8 or 11 Latin letters and digits.";
  if (field.dataset.validate === "country" && !/^[A-Za-z]{2}$/.test(value))
    return "Enter a two-letter country code, such as DE.";
  if (field.dataset.validate === "asset" && !/^[A-Za-z0-9]{1,16}$/.test(value))
    return "Enter an asset code using Latin letters and digits.";
  if (field.dataset.validate === "address" && /\s/.test(value))
    return "The address must not contain spaces.";
  if (field.dataset.validate === "routing") {
    const form = field.form;
    const type = (
      form?.elements.namedItem("routingType") as Control | null
    )?.value.trim();
    if (!type) return "Enter the routing code type.";
  }
  if (
    field.name === "routingType" &&
    !(
      field.form?.elements.namedItem("routingValue") as Control | null
    )?.value.trim()
  )
    return "Enter the routing code.";
  if (field.validity.patternMismatch)
    return field.name === "code"
      ? "Enter the 6 digits from your authenticator app."
      : "Check the value format.";
  if (field.validity.typeMismatch || field.validity.badInput)
    return "Check the value format.";
  if (
    field instanceof HTMLSelectElement &&
    !Array.from(field.options).some(
      (o) => o.value === field.value && !o.disabled,
    )
  )
    return "Select a value from the list.";
  return "";
}
const Context = createContext<{
  id: string;
  errors: Record<string, string>;
  clearError: (name: string) => void;
} | null>(null);
export function ValidatedForm({
  children,
  onSubmit,
  ...props
}: FormHTMLAttributes<HTMLFormElement>) {
  const id = useId(),
    [errors, setErrors] = useState<Record<string, string>>({});
  const collect = (form: HTMLFormElement, all = false, name?: string) => {
    const next: Record<string, string> = {};
    for (const field of Array.from(form.elements)) {
      if (
        !(
          field instanceof HTMLInputElement ||
          field instanceof HTMLSelectElement ||
          field instanceof HTMLTextAreaElement
        ) ||
        !field.name
      )
        continue;
      if (all || field.name === name || Object.hasOwn(errors, field.name))
        next[field.name] = fieldError(field);
    }
    setErrors(next);
    return next;
  };
  return (
    <Context.Provider value={{ id, errors, clearError: (name) => setErrors((current) =>
      current[name] ? { ...current, [name]: "" } : current) }}>
      <form
        {...props}
        noValidate
        onBlurCapture={(e) => {
          const field = e.target as unknown as Control;
          if (field.name) collect(e.currentTarget, false, field.name);
        }}
        onChangeCapture={(e) => {
          const field = e.target as unknown as Control;
          if (Object.hasOwn(errors, field.name))
            collect(e.currentTarget, false, field.name);
        }}
        onSubmit={(e) => {
          const next = collect(e.currentTarget, true);
          const first = Object.keys(next).find((k) => next[k]);
          if (first) {
            e.preventDefault();
            const field = e.currentTarget.elements.namedItem(first) as Control | null;
            const target = field?.dataset.validationTarget;
            if (target) document.getElementById(target)?.focus();
            else field?.focus();
            return;
          }
          onSubmit?.(e);
        }}
      >
        {children}
      </form>
    </Context.Provider>
  );
}

export function ValidatedPicker({ label, name, onSelect, ...props }: SearchSelectProps & { name: string }) {
  const context = useContext(Context);
  const { t } = useTranslation();
  const id = useId();
  const error = context?.errors[name];
  const errorId = `${id}-error`;
  return (
    <div className="validated-picker">
      <span id={`${id}-label`}>{label}</span>
      <SearchSelect
        {...props}
        id={id}
        label={label}
        labelledBy={`${id}-label`}
        name={name}
        invalid={Boolean(error)}
        describedBy={error ? errorId : undefined}
        onSelect={(value) => {
          context?.clearError(name);
          onSelect(value);
        }}
      />
      {error && <span className="field-error" id={errorId} role="alert">{t(error)}</span>}
    </div>
  );
}
export function PasswordField({ label, name, hint, ...props }: ComponentPropsWithRef<"input"> & {
  label: string; name: string; hint?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const error = useContext(Context)?.errors[name];
  const toggleLabel = name === "confirmPassword" ? "Show password confirmation" : "Show password";
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-control">
        <input {...props} id={id} name={name} type={visible ? "text" : "password"} data-password=""
          autoCapitalize="none" spellCheck={false} aria-invalid={Boolean(error)}
          aria-describedby={error ? id + "-error" : hint ? id + "-hint" : undefined} />
        <button type="button" aria-label={t(toggleLabel)} aria-controls={id} aria-pressed={visible}
          onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {hint && !error && <span className="field-hint" id={id + "-hint"}>{hint}</span>}
      {error && <span className="field-error" id={id + "-error"} role="alert">{t(error)}</span>}
    </div>
  );
}

export function AmountField({ value, onChange, available, minimum, maximum }: {
  value: string; onChange: (value: string) => void; available?: string; minimum?: string; maximum?: string;
}) {
  const { t } = useTranslation();
  const context = useContext(Context);
  const balance = decimalUnits(available ?? "") ?? 0n;
  const limit = decimalUnits(maximum ?? "");
  const capped = limit !== null && limit < balance;
  const usable = capped ? limit : balance;
  const id = useId();
  return (
    <div className="wallet-amount-field">
      <ValidatedLabel>
        {t("Amount")}
        <input id={id} name="amount" data-validate="amount" data-available={available}
          data-minimum={minimum} data-maximum={maximum} maxLength={49} inputMode="decimal"
          required pattern="[0-9]+([.,][0-9]{1,18})?" value={value}
          onChange={event => onChange(event.target.value)} placeholder="0.00" />
      </ValidatedLabel>
      <button className="amount-max" type="button" aria-controls={id}
        disabled={usable <= 0n || usable < (decimalUnits(minimum ?? "") ?? 0n)}
        onClick={() => {
          onChange((capped ? maximum : available)!);
          context?.clearError("amount");
        }}>{t("Max")}</button>
    </div>
  );
}

export function ValidatedLabel({
  children,
  hint,
  ...props
}: LabelHTMLAttributes<HTMLLabelElement> & { hint?: string }) {
  const context = useContext(Context),
    { t } = useTranslation();
  let error = "",
    errorId = "",
    hintId = "";
  const content = Children.map(children, (child) => {
    if (
      !context ||
      !isValidElement(child) ||
      !["input", "select", "textarea"].includes(String(child.type))
    )
      return child;
    const input = child as ReactElement<{
      name?: string;
      "aria-describedby"?: string;
      "aria-label"?: string;
    }>;
    if (!input.props.name) return child;
    error = context.errors[input.props.name] || "";
    errorId = `${context.id}-${input.props.name}-error`;
    hintId = hint ? `${context.id}-${input.props.name}-hint` : "";
    // The hint gives the format up front; an error replaces it once the value is checked.
    const described = [input.props["aria-describedby"], error ? errorId : hintId].filter(Boolean).join(" ");
    return cloneElement(input, {
      "aria-label": input.props["aria-label"] || Children.toArray(children).filter(part => typeof part === "string" || typeof part === "number").join(" ").trim(),
      "aria-invalid": Boolean(error),
      "aria-describedby": described || undefined,
    } as object);
  });
  return (
    <label {...props}>
      {content}
      {hint && !error && <span className="field-hint" id={hintId || undefined}>{hint}</span>}
      {error && (
        <span className="field-error" id={errorId} role="alert">
          {t(error)}
        </span>
      )}
    </label>
  );
}
