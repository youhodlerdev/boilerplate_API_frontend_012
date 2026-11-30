import { Slot } from "@radix-ui/react-slot";
import type { ComponentProps } from "react";
import { cn } from "./cn";

export const panelClass = "overflow-hidden rounded-panel border border-line bg-white";

/** A white card with the shared border and radius. Padding and layout belong to its content. */
export function Panel({ className, asChild = false, ...props }: ComponentProps<"div"> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "div";
  return <Comp data-slot="panel" className={cn(panelClass, className)} {...props} />;
}

/** A panel's title row with a divider below and an optional action on the right. */
export function PanelHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="panel-header" className={cn("flex items-center justify-between border-b border-line p-[23px]", className)} {...props} />;
}

/** The title of a panel or section. */
export function PanelTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 data-slot="panel-title" className={cn("text-[16px] font-[600] tracking-[-0.3px]", className)} {...props} />;
}
