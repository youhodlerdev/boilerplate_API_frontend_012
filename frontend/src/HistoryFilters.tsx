import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { describeDateRange } from "./historyDates";
import { type Operation } from "./api";

export const emptyHistoryFilters = { asset: "", status: "", start: "", end: "", operationId: "" };
export type TransactionFilters = typeof emptyHistoryFilters;

export function operationAssets(operation: Operation) {
  return [
    operation.principal_amount.currency, operation.target_currency,
    operation.target_amount?.currency, operation.ledger_posted_target_amount?.currency,
  ].filter((asset): asset is string => Boolean(asset));
}

export function matchesHistory(operation: Operation, filters: TransactionFilters) {
  const date = Date.parse(operation.created_at);
  if (filters.start && date < Date.parse(`${filters.start}T00:00:00`)) return false;
  if (filters.end) {
    const nextDay = new Date(`${filters.end}T00:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    if (date >= nextDay.getTime()) return false;
  }
  return (!filters.asset || operationAssets(operation).includes(filters.asset)) &&
    (!filters.status || operation.status === filters.status) &&
    (!filters.operationId || operation.id.toLowerCase().includes(filters.operationId));
}

export function AppliedHistoryFilters({ filters, statuses, onRemove }: {
  filters: TransactionFilters;
  statuses: Record<string, string>;
  onRemove: (values: Record<string, string>) => void;
}) {
  const { t, i18n } = useTranslation();
  const { start, end, asset, status, operationId } = filters;
  const chips = [
    { key: "asset", value: asset, fields: ["asset"] },
    { key: "status", value: status && t(statuses[status] ?? status), fields: ["status"] },
    { key: "dates", value: (start || end) && describeDateRange(start, end, i18n.language, t).label, fields: ["start", "end"] },
    { key: "id", value: operationId, fields: ["operationId"] },
  ];
  return (
    <div className="applied-filters">
      {chips.filter(({ value }) => value).map(({ key, value, fields }) => (
        <button type="button" key={key} title={value} aria-label={t("Remove filter: {{value}}", { value })}
          onClick={() => onRemove(Object.fromEntries(fields.map((field) => [field, ""])))}>
          <span>{value}</span><X size={14} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
