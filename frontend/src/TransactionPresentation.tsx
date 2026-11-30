import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Repeat2, ReceiptText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge, operationStatusTone } from "./ui/badge";

const types = {
  deposits: { label: "Deposit transaction", Icon: ArrowDownLeft },
  withdrawals: { label: "Withdrawal", Icon: ArrowUpRight },
  conversions: { label: "Conversion", Icon: Repeat2 },
  "internal-transfers": { label: "Internal transfer", Icon: ArrowLeftRight },
};

export function transactionType(family: string) {
  return Object.hasOwn(types, family) ? types[family as keyof typeof types] : { label: "Transaction", Icon: ReceiptText };
}

export const statusLabels: Record<string, string> = {
  requested: "Requested",
  admissible: "Accepted",
  executing: "Processing",
  pending_approval: "Pending approval",
  pending_admission: "Pending admission",
  pending_compliance: "Compliance review",
  executed: "Executed",
  settled: "Settled",
  ledger_visible: "Posted to ledger",
  failed: "Failed",
  cancelled: "Cancelled",
  partially_settled: "Partially settled",
};

export function TransactionStatus({ status }: { status: string }) {
  const { t } = useTranslation();
  return <Badge dot tone={operationStatusTone(status)}>{t(statusLabels[status] ?? status)}</Badge>;
}
