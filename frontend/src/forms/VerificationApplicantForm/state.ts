import { makeObservable, observable, runInAction } from "mobx";
import { z } from "zod";
import { companyLegalForms } from "../../../../shared/verification";
import { FormBase } from "../core/FormBase";

type Flags = { legalFormRequired: boolean };

// The legal form becomes required only after the verification service asks for it.
const makeSchema = (flags: Flags) => z.object({
  applicant: z.enum(["individual", "company"]),
  country: z.string().min(1, "This field is required."),
  legalForm: z.union([z.literal(""), z.enum(companyLegalForms)]),
}).superRefine((values, context) => {
  if (flags.legalFormRequired && values.applicant === "company" && !values.legalForm)
    context.addIssue({ code: "custom", path: ["legalForm"], message: "This field is required." });
});
type Schema = ReturnType<typeof makeSchema>;

export type VerificationApplicantArgs = {
  /** Requests the verification link and resolves with the API error code, if any. */
  readonly request: (body: Record<string, string>) => Promise<string | undefined>;
};

export class VerificationApplicantFormState extends FormBase<Schema, VerificationApplicantArgs> {
  readonly flags: Flags;

  constructor(args: VerificationApplicantArgs) {
    const flags = observable({ legalFormRequired: false });
    super({
      schema: makeSchema(flags), args,
      fields: {
        applicant: { label: "Applicant type", value: "individual" },
        country: { label: "Country", value: "" },
        legalForm: { label: "Company legal form", value: "" },
      },
    });
    this.flags = flags;
    makeObservable(this, { flags: observable });
  }

  // A method, not a getter: mobx-react-form evaluates class getters while its constructor runs.
  needsLegalForm() {
    return this.flags.legalFormRequired && this.field("applicant").value === "company";
  }

  chooseApplicant() {
    this.clearSecrets(["legalForm"]);
  }

  protected async submitValid({ applicant, country, legalForm }: z.output<Schema>) {
    const code = await this.args.request({
      applicant_type: applicant,
      country,
      ...(this.needsLegalForm() && legalForm ? { legal_form: legalForm } : {}),
    });
    if (code === "legal_form_required" && applicant === "company")
      runInAction(() => { this.flags.legalFormRequired = true; });
  }
}
