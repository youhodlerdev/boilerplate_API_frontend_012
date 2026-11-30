import { action, makeObservable, observable } from "mobx";
import { z } from "zod";
import { RequestError } from "../../api";
import { failureText, sourceError } from "../../data/DataBoundary";
import type { AuthenticatorSetup } from "../../data/profile";
import { FormBase } from "../core/FormBase";
import { seal, type Sensitive } from "../../sensitive";

type Step = { setup: AuthenticatorSetup | null };

const required = "This field is required.";

// Enabling asks for the password first, then a code from the scanned app; disabling asks for both.
const makeSchema = (enabled: boolean, step: Step) => z.object({
  password: z.string().max(1024, "This value is too long."),
  code: z.string().trim(),
}).superRefine((values, context) => {
  const needsPassword = enabled || !step.setup;
  const needsCode = enabled || Boolean(step.setup);
  if (needsPassword && !values.password)
    context.addIssue({ code: "custom", path: ["password"], message: required });
  if (needsCode && !values.code)
    context.addIssue({ code: "custom", path: ["code"], message: required });
  else if (needsCode && !/^[0-9]{6}$/.test(values.code))
    context.addIssue({ code: "custom", path: ["code"], message: "Enter the 6 digits from your authenticator app." });
});
type Schema = ReturnType<typeof makeSchema>;

export type AuthenticatorArgs = {
  /** Whether an authenticator is currently enabled: the form then disables it. */
  readonly enabled: boolean;
  /** The `Authenticator` node steps: prepare a setup, confirm it, or remove the authenticator. */
  readonly prepare: (input: { readonly password: Sensitive }) => Promise<AuthenticatorSetup>;
  readonly enable: (input: { readonly code: string }) => Promise<void>;
  readonly disable: (input: { readonly password: Sensitive; readonly code: string }) => Promise<void>;
  /** Runs after the setting changes; the session is signed out on every device. */
  readonly onChanged: () => Promise<void>;
};

export class AuthenticatorFormState extends FormBase<Schema, AuthenticatorArgs> {
  // Plain observable state, not a class getter: mobx-react-form evaluates getters while its
  // constructor runs and would cache them before this field exists.
  readonly step: Step;

  constructor(args: AuthenticatorArgs) {
    const step = observable({ setup: null as AuthenticatorSetup | null }, { setup: observable.ref });
    super({
      schema: makeSchema(args.enabled, step), args,
      fields: { password: { label: "Current password", value: "" }, code: { label: "Verification code", value: "" } },
    });
    this.step = step;
    makeObservable(this, { setSetup: action });
  }

  setSetup(setup: AuthenticatorSetup | null) {
    this.step.setup = setup;
  }

  protected async submitValid({ password, code }: z.output<Schema>) {
    const { enabled, prepare, enable, disable, onChanged } = this.args;
    this.setApiError("");
    try {
      if (!enabled && !this.step.setup) {
        this.setSetup(await prepare({ password: seal(password) }));
      } else {
        await (enabled ? disable({ password: seal(password), code }) : enable({ code }));
        this.setSetup(null);
        this.clearSecrets(["code"]);
        await onChanged();
      }
    } catch (error) {
      // An expired setup cannot be confirmed; start again from the password.
      const cause = sourceError(error);
      if (cause instanceof RequestError && cause.code === "mfa_setup_expired") {
        this.setSetup(null);
        this.clearSecrets(["code"]);
      }
      this.setApiError(failureText(error));
    } finally {
      this.clearSecrets(["password"]);
    }
  }
}
