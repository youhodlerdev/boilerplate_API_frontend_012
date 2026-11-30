import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";
import { Tooltip, type TooltipAlign } from "./tooltip";

export const iconButtonVariants = cva(
  "inline-grid shrink-0 place-items-center disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Toolbar and header utilities: Refresh, Help, a row's Hide. */
        ghost: "rounded-[7px] text-muted hover:bg-surface-soft",
        /** A round outlined operation in a list row: Withdraw, Exchange. */
        outline: "rounded-full border border-line bg-white text-brand transition-[background-color,border-color] duration-150 enabled:hover:border-accent-line enabled:hover:bg-accent-soft disabled:opacity-45",
        /** An operation in a table row, matching the secondary button. */
        secondary: "rounded-full border border-line bg-white text-brand hover:bg-surface-soft",
        /** The row's main operation: Deposit. */
        primary: "rounded-full border border-transparent bg-brand text-white transition-[background-color,border-color] duration-150 enabled:hover:bg-brand-hover disabled:opacity-45",
        /** Dismiss on a light surface: a dialog's ×. */
        soft: "rounded-full bg-surface-soft text-muted hover:bg-accent-soft",
        /** Dismiss on the dark brand surface. */
        inverse: "rounded-full bg-[#ffffff17] text-white hover:bg-[#ffffff32]",
      },
      size: {
        xs: "size-[30px]",
        sm: "size-[33px]",
        md: "size-[38px]",
        lg: "size-10",
        xl: "size-11 rounded-[11px]",
      },
    },
    defaultVariants: { variant: "ghost", size: "sm" },
  },
);

export type IconButtonProps = Omit<ComponentProps<"button">, "aria-label" | "title"> & VariantProps<typeof iconButtonVariants> & {
  /** The accessible name, also shown as the tooltip. */
  label: string;
  /** Tooltip text when it should differ from the name, such as why the action is disabled. */
  tooltip?: string;
  /** `end` for the last control in a row, so the tooltip opens inward. */
  tooltipAlign?: TooltipAlign;
  /** Set false where a visible label next to the control already explains it. */
  showTooltip?: boolean;
  asChild?: boolean;
};

/** An icon-only button. It always has an accessible name, and by default a tooltip with that name. */
export function IconButton({ label, tooltip, tooltipAlign, showTooltip = true, className, variant, size, asChild = false, type, disabled, ...props }: IconButtonProps) {
  const Comp = asChild ? Slot : "button";
  const button = (
    <Comp
      data-slot="icon-button"
      aria-label={label}
      className={cn(iconButtonVariants({ variant, size }), className)}
      type={asChild ? type : (type ?? "button")}
      disabled={disabled}
      {...props}
    />
  );
  return showTooltip ? <Tooltip content={tooltip ?? label} align={tooltipAlign}>{button}</Tooltip> : button;
}
