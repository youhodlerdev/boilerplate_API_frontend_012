import type { ComponentProps } from "react";
import { cn } from "./cn";

/** A placeholder block for content that is loading. Size it with utilities; it is hidden from assistive technology. */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="skeleton" aria-hidden="true" className={cn("animate-pulse rounded-control bg-[#e8eee4] motion-reduce:animate-none", className)} {...props} />;
}
