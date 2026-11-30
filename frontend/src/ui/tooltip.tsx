import { Slot } from "@radix-ui/react-slot";
import { isValidElement, type ReactNode } from "react";
import "./tooltip.css";

export type TooltipTone = "default" | "inverse";
export type TooltipAlign = "center" | "end";
export type TooltipSide = "top" | "bottom";

/**
 * Shows `content` above its single child on hover and keyboard focus; without `content` the child
 * renders alone. The child keeps its own accessible name (the tooltip is visual only), so an
 * icon-only control still needs `aria-label`; prefer `IconButton`, which sets both.
 * `align="end"` opens toward the left for the last control in a row; `side="bottom"` opens below,
 * for controls at the top edge of a clipping container; `tone="inverse"` is light, for the dark brand surface.
 */
export function Tooltip({ content, children, tone, align, side }: {
  content?: string;
  children: ReactNode;
  tone?: TooltipTone;
  align?: TooltipAlign;
  side?: TooltipSide;
}) {
  if (!content) return <>{children}</>;
  const attributes = {
    "data-tooltip": content,
    "data-tooltip-tone": tone === "inverse" ? tone : undefined,
    "data-tooltip-align": align === "end" ? align : undefined,
    "data-tooltip-side": side === "bottom" ? side : undefined,
  };
  // A disabled control is dimmed with opacity, which would also fade its tooltip and trap it under
  // later content; the tooltip then belongs to a wrapper outside that dimming.
  const disabled = isValidElement<{ disabled?: boolean }>(children) && children.props.disabled === true;
  if (disabled) return <span className="tooltip-anchor" {...attributes}>{children}</span>;
  return <Slot {...attributes}>{children}</Slot>;
}
