import { z } from "zod";
import { failureText, sourceError } from "../../data/DataBoundary";
import { FormBase } from "../core/FormBase";
import { RequestError } from "../../api";

const schema = z.object({
  code: z.string().trim().min(1, "This field is required.")
    .regex(/^[0-9]{6}$/, "Enter the 6 digits from your authenticator app."),
});

type Input = { readonly code: string };
type Args = { readonly submit: (input: Input) => Promise<unknown> };

export class VerifySignInFormState extends FormBase<typeof schema, Args> {
  constructor(args: Args) {
    super({ schema, args, fields: { code: { label: "Verification code", value: "" } } });
  }

  protected async submitValid({ code }: z.output<typeof schema>) {
    this.setApiError("");
    try {
      await this.args.submit({ code });
      this.clearSecrets(["code"]);
    } catch (error) {
      const cause = sourceError(error);
      if (cause instanceof RequestError && cause.code === "invalid_mfa_code") {
        this.clearSecrets(["code"]);
        this.field("code").invalidate(failureText(cause));
        return;
      }
      this.setApiError(failureText(error));
    }
  }
}
