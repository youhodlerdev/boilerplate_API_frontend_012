import { observer } from "mobx-react-lite";
import { lazy, Suspense, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Operation } from "../../api";
import { assetOption } from "../../AssetIcon";
import { operationAssets, type TransactionFilters } from "../../HistoryFilters";
import { SearchSelect } from "../../SearchSelect";
import { Form, useFormState, useLatestCallback } from "../core/Form";
import { TextField } from "../core/fields";
import { HistoryFiltersFormState } from "./state";

const DateRangePicker = lazy(() => import("../../DateRangePicker"));

export const HistoryFiltersForm = observer(function HistoryFiltersForm({ statuses, assets, operations, applied, onApply }: {
  applied: TransactionFilters;
  statuses: Record<string, string>;
  assets: readonly string[];
  operations?: readonly Operation[];
  onApply: (filters: TransactionFilters) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const apply = useLatestCallback(onApply);
  const form = useFormState(() => new HistoryFiltersFormState(applied, { onApply: apply }));
  useEffect(() => form.load(applied), [form, applied]);
  // Assets seen on loaded pages stay selectable after paging away from them.
  const [observedAssets, setObservedAssets] = useState<readonly string[]>([]);
  useEffect(() => {
    if (!operations?.length) return;
    const pageAssets = operations.flatMap(operationAssets);
    setObservedAssets((previous) => {
      const next = [...new Set([...previous, ...pageAssets])];
      return next.length === previous.length ? previous : next;
    });
  }, [operations]);
  const asset = String(form.field("asset").value);
  const status = String(form.field("status").value);
  const assetOptions = [
    { value: "", label: t("All assets") },
    ...[...new Set([...assets, ...observedAssets, asset])].filter(Boolean).sort().map((code) => assetOption(code)),
  ];
  const statusOptions = [
    { value: "", label: t("All statuses") },
    ...Object.entries(statuses).map(([value, label]) => ({ value, label: t(label) })),
  ];
  return (
    <Form form={form} className="history-filters" aria-label={t("Transaction filters")}>
      <div className="history-filter-field">
        <label htmlFor={`${id}-asset`}>{t("Asset")}</label>
        <SearchSelect id={`${id}-asset`} options={assetOptions} value={asset}
          onSelect={(value) => form.field("asset").set(value)} label={t("Asset")} placeholder={t("All assets")}
          searchLabel={t("Search assets")} searchPlaceholder={t("Search assets")} />
      </div>
      <div className="history-filter-field">
        <label htmlFor={`${id}-status`}>{t("Status")}</label>
        <SearchSelect id={`${id}-status`} options={statusOptions} value={status}
          onSelect={(value) => form.field("status").set(value)} label={t("Status")} placeholder={t("All statuses")} />
      </div>
      <div className="history-filter-field history-filter-dates">
        <label htmlFor={`${id}-dates`}>{t("Date range")}</label>
        <Suspense fallback={<button id={`${id}-dates`} className="search-select-trigger" type="button" disabled>{t("Any date")}</button>}>
          <DateRangePicker id={`${id}-dates`} start={String(form.field("start").value)} end={String(form.field("end").value)}
            onChange={(start, end) => form.setDates(start, end)} />
        </Suspense>
      </div>
      <TextField field={form.field("operationId")} labelClassName="history-filter-field history-filter-id" type="search"
        maxLength={36} autoComplete="off" spellCheck={false} />
      <div className="history-filter-actions">
        <button className="button secondary" type="submit">{t("Apply filters")}</button>
        {(Object.values(applied).some(Boolean) || form.hasDraft()) && (
          <button type="button" className="text-button" onClick={() => form.clear()}>{t("Clear filters")}</button>
        )}
      </div>
    </Form>
  );
});
