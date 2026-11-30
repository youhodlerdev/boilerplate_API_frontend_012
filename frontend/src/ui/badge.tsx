import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";

export const badgeVariants = cva("", {
  variants: {
    variant: {
      /** A tinted pill: an account or operation status. */
      pill: "rounded-full px-[7px] py-[5px] text-[11px]",
      /** Coloured text after a dot, for status lines inside a summary. */
      text: "mt-1 flex items-center gap-1.5 text-[12px] leading-[1.25] before:size-1.5 before:rounded-full before:bg-current before:content-['']",
    },
    tone: { neutral: "", success: "", warning: "", danger: "", info: "" },
    /** Adds a leading dot to a pill. */
    dot: {
      true: "",
      false: "",
    },
  },
  compoundVariants: [
    { variant: "pill", dot: true, className: "inline-flex items-center gap-1.5 font-[550] leading-[1.25] before:h-[5px] before:flex-[0_0_5px] before:rounded-full before:bg-current before:content-['']" },
    { variant: "pill", tone: "neutral", className: "bg-[#f0f2ed] text-muted" },
    { variant: "pill", tone: "success", className: "bg-[#edf5e6] text-[#35653c]" },
    { variant: "pill", tone: "warning", className: "bg-[#fbf3db] text-[#775514]" },
    { variant: "pill", tone: "danger", className: "bg-[#faeee8] text-[#824530]" },
    { variant: "pill", tone: "info", className: "bg-[#eaf2f6] text-[#315e78]" },
    { variant: "text", tone: "neutral", className: "text-[#5b6861]" },
    { variant: "text", tone: "success", className: "text-[#3e7054]" },
    { variant: "text", tone: "warning", className: "text-[#8a602b]" },
    { variant: "text", tone: "danger", className: "text-[#824530]" },
    { variant: "text", tone: "info", className: "text-[#315e78]" },
  ],
  defaultVariants: { variant: "pill", tone: "neutral", dot: false },
});

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;
export type BadgeProps = ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

/** A short status or state label. Choose the tone by meaning, never by the nearest page's colour. */
export function Badge({ className, variant, tone, dot, ...props }: BadgeProps) {
  return <span data-slot="badge" data-tone={tone ?? "neutral"} className={cn(badgeVariants({ variant, tone, dot }), className)} {...props} />;
}

const operationTones: Record<string, BadgeTone> = {
  settled: "success",
  ledger_visible: "success",
  executed: "success",
  failed: "danger",
  requested: "warning",
  pending_approval: "warning",
  pending_admission: "warning",
  pending_compliance: "warning",
  partially_settled: "warning",
  executing: "info",
  admissible: "info",
};

/** The tone of an operation status from the API; unknown statuses stay neutral. */
export function operationStatusTone(status: string): BadgeTone {
  return operationTones[status] ?? "neutral";
}

/** The tone of a client account status. */
export function accountStatusTone(status: string): BadgeTone {
  return status === "active" ? "success" : status === "suspended" ? "warning" : "neutral";
}
