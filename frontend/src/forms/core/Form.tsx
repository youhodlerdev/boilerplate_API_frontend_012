import { observer } from "mobx-react-lite";
import {
  createContext, useContext, useEffect, useRef, useState, type FormHTMLAttributes, type ReactNode,
} from "react";
import type { FormBase } from "./FormBase";

type AnyForm = FormBase<never, unknown> & {
  submit(): Promise<unknown>;
  dispose?: () => void;
  hasError: boolean;
  submitting: boolean;
};
const FormContext = createContext<AnyForm | null>(null);

/** Creates a form once for the component's lifetime and disposes it on unmount. */
export function useFormState<TForm>(create: () => TForm): TForm {
  const [form] = useState(create);
  useEffect(() => () => (form as { dispose?: () => void }).dispose?.(), [form]);
  return form;
}

/**
 * A stable function that always calls the latest `callback`. Forms are created once, so callbacks
 * passed to their state must not capture the props or URL of the first render.
 */
export function useLatestCallback<TArgs extends unknown[], TResult>(
  callback: (...args: TArgs) => TResult,
): (...args: TArgs) => TResult {
  const latest = useRef(callback);
  latest.current = callback;
  const [stable] = useState(() => (...args: TArgs) => latest.current(...args));
  return stable;
}

export function useCurrentForm() {
  return useContext(FormContext);
}

/**
 * Native form element bound to a FormBase. Submitting validates every field, focuses the first
 * invalid control, and otherwise runs the form's command.
 */
export const Form = observer(function Form({ form, children, ...props }: {
  form: unknown;
  children: ReactNode;
} & Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit">) {
  const element = useRef<HTMLFormElement>(null);
  const instance = form as AnyForm;
  return (
    <FormContext.Provider value={instance}>
      <form {...props} ref={element} noValidate aria-busy={instance.submitting || undefined} onSubmit={(event) => {
        event.preventDefault();
        if (instance.submitting) return;
        void instance.submit().then(() => {
          if (!instance.hasError) return;
          const invalid = element.current?.querySelector<HTMLElement>("[aria-invalid='true'], [data-invalid='true']");
          invalid?.focus();
        });
      }}>
        {children}
      </form>
    </FormContext.Provider>
  );
});
