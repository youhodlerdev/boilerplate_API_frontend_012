import { z } from "zod";
import { failureText } from "../../data/DataBoundary";
import { seal, type Sensitive } from "../../sensitive";
import { FormBase } from "../core/FormBase";
import type { AuthArgs } from "../auth/shared";

const required = "This field is required.";
const tooLong = "This value is too long.";

const schema = z.object({
  name: z.string().trim().min(1, required).max(80, tooLong),
  email: z.string().trim().min(1, required).max(254, tooLong)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address."),
  password: z.string().min(1, required).min(8, "Use at least 8 characters.").max(1024, tooLong),
  confirmPassword: z.string().min(1, required).max(1024, tooLong),
}).refine((values) => values.password === values.confirmPassword, {
  path: ["confirmPassword"], message: "Passwords do not match.",
});

type Input = { readonly email: string; readonly name: string; readonly password: Sensitive };

export class SignUpFormState extends FormBase<typeof schema, AuthArgs<Input>> {
  constructor(args: AuthArgs<Input>) {
    super({
      schema, args,
      fields: {
        name: { label: "Name", value: "" },
        email: { label: "Email address", value: "" },
        password: { label: "Password", value: "" },
        confirmPassword: { label: "Confirm password", value: "" },
      },
    });
  }

  protected async submitValid({ email, name, password }: z.output<typeof schema>) {
    this.setApiError("");
    try {
      await this.args.submit({ email, name, password: seal(password) });
      this.clearSecrets(["password", "confirmPassword"]);
    } catch (error) {
      // Keep the identity fields so a resumable registration can be submitted again.
      this.setApiError(failureText(error));
      this.clearSecrets(["password", "confirmPassword"]);
    }
  }
}
