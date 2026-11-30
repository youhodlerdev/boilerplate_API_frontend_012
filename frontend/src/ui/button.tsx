import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";

const pill = "justify-center gap-[10px] rounded-full border border-transparent px-[17px] py-[10px] text-[13px] font-[550] min-h-[42px]";

export const buttonVariants = cva(
  "inline-flex items-center disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** The one main action of a group: Continue, Create, Confirm. */
        primary: `${pill} bg-brand text-white hover:bg-brand-hover`,
        /** Cancel, Back, Close and alternative actions next to a primary one. */
        secondary: `${pill} border-line bg-white text-brand hover:bg-surface-soft`,
        /** A highlighted call to action on a dark brand surface. */
        lime: `${pill} bg-accent-highlight px-4 py-[11px] text-brand hover:bg-accent-soft`,
        /** A quiet text action with an optional icon: Refresh, Show hidden assets. */
        text: "min-h-9 gap-[7px] text-[13px] text-accent",
      },
      size: {
        md: "",
        sm: "",
        /** A page heading's action: regular on desktop, compact on phones. */
        page: "",
      },
    },
    compoundVariants: [
      { variant: ["primary", "secondary", "lime"], size: "sm", className: "min-h-[38px] px-[13px] py-2 text-[12px]" },
      { variant: ["primary", "secondary", "lime"], size: "page", className: "max-[650px]:gap-1.5 max-[650px]:px-[13px] max-[650px]:py-2 max-[650px]:text-[12px]" },
    ],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & {
  /** Render the child element (a router `Link`, an `<a>`) with button styling instead of a `<button>`. */
  asChild?: boolean;
};

/**
 * The wallet's action button. Icons go directly inside, before or after the label; the button owns
 * their spacing. Like a native button it submits its form unless `type="button"` is set.
 */
export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      data-variant={variant ?? "primary"}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
