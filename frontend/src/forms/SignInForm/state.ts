import { z } from "zod";
import { failureText } from "../../data/DataBoundary";
import { seal, type Sensitive } from "../../sensitive";
import { FormBase } from "../core/FormBase";
import type { AuthArgs } from "../auth/shared";

const schema = z.object({
  email: z.string().trim().min(1, "This field is required.").max(254, "This value is too long.")
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address."),
  password: z.string().min(1, "This field is required.").max(1024, "This value is too long."),
});

type Input = { readonly email: string; readonly password: Sensitive };

export class SignInFormState extends FormBase<typeof schema, AuthArgs<Input>> {
  constructor(args: AuthArgs<Input>) {
    super({
      schema, args,
      fields: { email: { label: "Email address", value: "" }, password: { label: "Password", value: "" } },
    });
  }

  protected async submitValid({ email, password }: z.output<typeof schema>) {
    this.setApiError("");
    try {
      await this.args.submit({ email, password: seal(password) });
      this.clearSecrets(["password"]);
    } catch (error) {
      this.setApiError(failureText(error));
      this.clearSecrets(["password"]);
    }
  }
}
