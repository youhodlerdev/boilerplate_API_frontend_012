import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";

export const calloutVariants = cva(
  "my-[10px] mb-[18px] flex items-center gap-3 rounded-callout border px-[18px] py-[14px] text-[12px] leading-[1.6] max-[650px]:text-[11px]",
  {
    variants: {
      tone: {
        /** A failed request or a blocked action. */
        error: "border-[#efdbd0] bg-[#fff3ef] text-[#964c35]",
        /** Neutral information about the current state. */
        notice: "border-line bg-accent-soft text-brand",
      },
    },
    defaultVariants: { tone: "error" },
  },
);

export type CalloutProps = ComponentProps<"div"> & VariantProps<typeof calloutVariants>;

/**
 * An inline message about the surrounding content: a load or submit error, or a notice.
 * Errors are announced (`role="alert"`) unless a `role` is given. Put a retry action in `CalloutAction`.
 */
export function Callout({ className, tone, role, ...props }: CalloutProps) {
  return (
    <div
      data-slot="callout"
      data-tone={tone ?? "error"}
      role={role ?? ((tone ?? "error") === "error" ? "alert" : undefined)}
      className={cn(calloutVariants({ tone }), className)}
      {...props}
    />
  );
}

/** A text action at the end of a callout, such as Retry. */
export function CalloutAction({ className, type, ...props }: ComponentProps<"button">) {
  return <button data-slot="callout-action" type={type ?? "button"} className={cn("ms-auto whitespace-nowrap underline", className)} {...props} />;
}
