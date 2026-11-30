import { action, makeObservable, observable } from "mobx";
import MobxReactForm from "mobx-react-form";
import zodPlugin from "mobx-react-form/lib/validators/ZOD";
import { z } from "zod";
import { notifyError } from "../../notifications";

export type FieldSetup = { readonly label?: string; readonly value?: unknown };
export type FormFields<TValues> = { readonly [K in keyof TValues]: FieldSetup };

/** The form field shape the shared field components read. */
export type FormField = {
  readonly name: string;
  readonly label: string;
  readonly value: unknown;
  readonly error: string | null;
  readonly hasError: boolean;
  readonly disabled: boolean;
  set(value: unknown): void;
  focus(): void;
  bind(): {
    id?: string;
    name?: string;
    value?: unknown;
    onChange?: (event: unknown) => void;
    onBlur?: (event: unknown) => void;
    onFocus?: (event: unknown) => void;
  };
  invalidate(message?: string): void;
  resetValidation(deep?: boolean): void;
  validate(options?: { showErrors?: boolean }): Promise<unknown>;
};

// Matches the previous form behavior: check a field when it is left, then keep
// revalidating as the user types once a submit has shown the errors.
const options = {
  validateOnInit: false,
  validateOnBlur: true,
  validateOnChange: false,
  validateOnChangeAfterSubmit: true,
  showErrorsOnBlur: true,
  showErrorsOnSubmit: true,
  autoTrimValue: false,
};

/**
 * Base class for every wallet form: mobx-react-form state, a zod schema whose
 * messages are English translation keys, and one async `submitValid` command.
 */
export abstract class FormBase<TSchema extends z.ZodObject, TArgs = undefined> extends MobxReactForm {
  apiError = "";
  readonly args: TArgs;

  constructor(params: {
    schema: TSchema;
    fields: FormFields<z.input<TSchema>>;
    args: TArgs;
  }) {
    super(
      { fields: params.fields },
      {
        plugins: { zod: zodPlugin({ package: z, schema: params.schema }) },
        options,
        hooks: {
          onSuccess: () => this.submitValid(params.schema.parse(this.values())),
          onError: () => undefined,
        },
      },
    );
    this.args = params.args;
    makeObservable(this, { apiError: observable, setApiError: action });
  }

  /** Runs after validation passes; mobx-react-form keeps `submitting` true until it settles. */
  protected abstract submitValid(values: z.output<TSchema>): Promise<void> | void;

  /** Request failures that do not belong to a field are shown as a toast; field errors stay under fields. */
  setApiError(message: string) {
    this.apiError = message;
    if (message) notifyError(message);
  }

  /** Empties secret fields (passwords, one-time codes) without reporting them as missing. */
  clearSecrets(names: ReadonlyArray<keyof z.input<TSchema> & string>) {
    for (const name of names) {
      const field = this.$(name) as unknown as FormField;
      field.set("");
      // Blur (the field set is disabled while submitting) and the value change both schedule a debounced
      // check; cancel it so the emptied secret is not reported as missing.
      (field as unknown as { debouncedValidation?: { cancel?: () => void } }).debouncedValidation?.cancel?.();
      field.resetValidation();
    }
  }

  field<K extends keyof z.input<TSchema> & string>(name: K): FormField {
    return this.$(name) as unknown as FormField;
  }
}
