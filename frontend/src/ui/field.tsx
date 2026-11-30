import type { ComponentProps } from "react";
import { cn } from "./cn";

/**
 * Field parts for forms. Compose `Field` > `Label` + control + `Hint` / `FieldError`, and link them with
 * `id`, `aria-describedby` and `aria-invalid` on the control. Form state, validation and submission
 * belong to the form layer (frontend/src/forms); these parts only own appearance.
 */
export function Field({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="field" className={cn("flex min-w-0 flex-col gap-2", className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label data-slot="label" className={cn("text-[13px] text-ink", className)} {...props} />;
}

/** Help text under a control. */
export function Hint({ className, ...props }: ComponentProps<"span">) {
  return <span data-slot="hint" className={cn("block text-[12px] font-[400] leading-[1.5] text-muted", className)} {...props} />;
}

/** A validation message under a control. Render it only when there is an error. */
export function FieldError({ className, ...props }: ComponentProps<"span">) {
  return <span data-slot="field-error" className={cn("block text-[12px] font-[400] leading-[1.5] text-[#a13227]", className)} {...props} />;
}

export const inputClass =
  "min-h-11 w-full min-w-0 rounded-[9px] border border-line bg-white px-3 py-[10px] text-ink aria-invalid:border-[#b34438] aria-invalid:focus-visible:outline-[#b34438] disabled:cursor-not-allowed disabled:bg-surface-soft";

/** A text input with the wallet's field surface. Invalid state comes from `aria-invalid`. */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn(inputClass, className)} {...props} />;
}
