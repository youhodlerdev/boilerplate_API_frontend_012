import { z } from "zod";
import type { Account } from "../../api";
import { failureText } from "../../data/DataBoundary";
import { FormBase } from "../core/FormBase";

const schema = z.object({
  accountName: z.string().trim().min(1, "This field is required.").max(120, "This value is too long."),
});

export type CreateAccountArgs = {
  /** `ClientAccounts.create`: creates the account with this key and commits the re-read account list. */
  readonly create: (input: { readonly name: string; readonly key: string }) => Promise<Account>;
  readonly onCreated: (account: Account) => void | Promise<void>;
};

export class CreateAccountFormState extends FormBase<typeof schema, CreateAccountArgs> {
  // A retry of the same name after an ambiguous failure reuses its idempotency key.
  private attempt: { name: string; key: string } | null = null;

  constructor(args: CreateAccountArgs) {
    super({ schema, args, fields: { accountName: { label: "Account name", value: "" } } });
  }

  protected async submitValid({ accountName }: z.output<typeof schema>) {
    const key = this.attempt?.name === accountName ? this.attempt.key : crypto.randomUUID();
    this.attempt = { name: accountName, key };
    this.setApiError("");
    try {
      const account = await this.args.create({ name: accountName, key });
      await this.args.onCreated(account);
    } catch (error) {
      this.setApiError(failureText(error));
    }
  }
}
