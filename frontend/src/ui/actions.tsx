import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";

export const actionsVariants = cva(
  // Inside a dialog on a phone the buttons (not text actions) share the row and grow to a 44px touch target.
  "mt-5 flex flex-wrap gap-[10px] max-[680px]:in-data-[slot=dialog-content]:*:data-[slot=button]:not-data-[variant=text]:min-h-11 max-[680px]:in-data-[slot=dialog-content]:*:data-[slot=button]:not-data-[variant=text]:flex-auto",
  {
    variants: {
      align: { end: "justify-end", start: "justify-start", stretch: "w-full justify-end" },
    },
    defaultVariants: { align: "end" },
  },
);

/**
 * A row of actions under a form, a result or a dialog body. Order: Back / Cancel / Close first,
 * then an optional secondary action, then the one primary or destructive action last.
 */
export function Actions({ className, align, ...props }: ComponentProps<"div"> & VariantProps<typeof actionsVariants>) {
  return <div data-slot="actions" className={cn(actionsVariants({ align }), className)} {...props} />;
}
