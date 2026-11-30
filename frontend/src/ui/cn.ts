import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge the project's named tokens from index.css, so `rounded-[16px]` replaces `rounded-panel`.
const twMerge = extendTailwindMerge({
  extend: { theme: { radius: ["control", "callout", "panel", "dialog"] } },
});

/** Joins class names and lets later Tailwind utilities override earlier ones (`cn("px-4", "px-2")` → `px-2`). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
