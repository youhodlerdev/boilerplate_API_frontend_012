import { useTranslation } from "react-i18next";

export const verificationCapabilities = ["clients.read", "kyc.start_own"] as const;

const verificationLabels = {
  not_verified: "Not verified",
  in_progress: "In progress",
  submitted: "Submitted",
  in_review: "Under review",
  resubmission_required: "Resubmission required",
  form_k_ready: "Form K ready",
  verified: "Verified",
  rejected: "Rejected",
} as const;

export type Verification = {
  status: keyof typeof verificationLabels;
  linkAvailable: boolean;
  canStart?: boolean;
  localPreview?: boolean;
};

export function VerificationStatus({
  id,
  loading,
  status,
}: {
  id?: string;
  loading: boolean;
  status?: Verification["status"];
}) {
  const { t } = useTranslation();
  const label = loading
    ? "Checking…"
    : (status && verificationLabels[status]) || "Verification status unavailable";
  return (
    <span id={id} className="verification-status" data-status={status} role="status">
      {t(label)}
    </span>
  );
}
