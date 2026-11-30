import { action, makeObservable } from "mobx";
import { z } from "zod";
import { emptyHistoryFilters, type TransactionFilters } from "../../HistoryFilters";
import { FormBase } from "../core/FormBase";

const schema = z.object({
  asset: z.string(),
  status: z.string(),
  start: z.string(),
  end: z.string(),
  operationId: z.string().trim().max(36, "This value is too long.").transform((value) => value.toLowerCase()),
});

export type HistoryFiltersArgs = { readonly onApply: (filters: TransactionFilters) => void };

/** Draft transaction filters; applying sends them to the page, which owns the URL. */
export class HistoryFiltersFormState extends FormBase<typeof schema, HistoryFiltersArgs> {
  constructor(applied: TransactionFilters, args: HistoryFiltersArgs) {
    super({
      schema, args,
      fields: {
        asset: { label: "Asset", value: applied.asset },
        status: { label: "Status", value: applied.status },
        start: { value: applied.start },
        end: { value: applied.end },
        operationId: { label: "Transaction ID", value: applied.operationId },
      },
    });
    makeObservable(this, { load: action, setDates: action });
  }

  /** Mirrors filters applied elsewhere (chips, the URL) into the draft. */
  load(filters: TransactionFilters) {
    for (const [name, value] of Object.entries(filters)) {
      this.field(name as keyof TransactionFilters).set(value);
      this.field(name as keyof TransactionFilters).resetValidation();
    }
  }

  setDates(start: string, end: string) {
    this.field("start").set(start);
    this.field("end").set(end);
  }

  hasDraft() {
    return Object.values(this.values() as Record<string, string>).some(Boolean);
  }

  clear() {
    this.load(emptyHistoryFilters);
    this.args.onApply(emptyHistoryFilters);
  }

  protected submitValid(filters: z.output<typeof schema>) {
    this.args.onApply(filters);
  }
}
