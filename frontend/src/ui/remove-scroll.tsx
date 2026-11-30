import { Slot } from "@radix-ui/react-slot";
import type { ElementType, ReactNode, Ref } from "react";

/*
 * Stand-in for `react-remove-scroll`, aliased in vite.config.ts. Radix wraps modal dialogs and
 * popovers in it, and it injects a <style> element that the Content-Security-Policy
 * (style-src 'self') refuses on every open. The page scroll lock is a CSS rule in index.css
 * instead, as it was for the native <dialog> this engine replaced; focus trapping and outside
 * dismissal stay with Radix.
 */
type RemoveScrollProps = {
  as?: ElementType;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
  enabled?: boolean;
  allowPinchZoom?: boolean;
  shards?: unknown[];
  removeScrollBar?: boolean;
  noIsolation?: boolean;
  inert?: boolean;
  forwardProps?: boolean;
  gapMode?: string;
  [prop: string]: unknown;
};

export function RemoveScroll({
  as: Comp = Slot, enabled: _enabled, allowPinchZoom: _pinch, shards: _shards, removeScrollBar: _bar,
  noIsolation: _isolation, inert: _inert, forwardProps: _forward, gapMode: _gap, ...props
}: RemoveScrollProps) {
  return <Comp {...props} />;
}
RemoveScroll.classNames = { fullWidth: "width-before-scroll-bar", zeroRight: "right-scroll-bar-position" };
