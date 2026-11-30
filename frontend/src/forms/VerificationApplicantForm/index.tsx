import { observer } from "mobx-react-lite";
import { useTranslation } from "react-i18next";
import { companyLegalForms } from "../../../../shared/verification";
import { Form, useFormState, useLatestCallback } from "../core/Form";
import { CountryField, PickerField } from "../core/fields";
import { VerificationApplicantFormState, type VerificationApplicantArgs } from "./state";

/** Applicant details for a customer's own verification link. */
export const VerificationApplicantForm = observer(function VerificationApplicantForm({
  request, busy, onCancel,
}: VerificationApplicantArgs & {
  busy: boolean;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const latestRequest = useLatestCallback(request);
  const form = useFormState(() => new VerificationApplicantFormState({ request: latestRequest }));
  const pending = busy || form.submitting;
  const company = form.field("applicant").value === "company";
  return (
    <Form form={form} className="verification-form">
      <fieldset disabled={pending}>
        <legend>{t("Applicant details")}</legend>
        <PickerField field={form.field("applicant")} placeholder={t("Applicant type")} required
          options={[{ value: "individual", label: t("Individual") }, { value: "company", label: t("Company") }]}
          onChoose={() => form.chooseApplicant()} />
        <CountryField field={form.field("country")} label={company ? t("Country of registration") : undefined} />
        {form.needsLegalForm() && (
          <PickerField field={form.field("legalForm")} placeholder={t("Select a legal form")} required
            options={companyLegalForms.map((value) => ({ value, label: value }))} />
        )}
        <div className="profile-detail-actions">
          <button className="button" type="submit" disabled={pending}>{t(pending ? "Getting link…" : "Get verification link")}</button>
          <button className="button secondary" type="button" disabled={pending} onClick={onCancel}>{t("Cancel")}</button>
        </div>
      </fieldset>
    </Form>
  );
});
