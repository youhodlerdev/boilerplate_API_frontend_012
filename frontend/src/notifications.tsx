import { useEffect, useRef } from "react";
import { Toaster, toast } from "sonner";
// Bundle sonner's stylesheet: the production CSP blocks the inline <style> it would inject.
import "sonner/dist/styles.css";
import i18n from "./i18n";

// Toasts live in a manual popover so they can be raised above an open modal <dialog>, which
// otherwise sits in the browser's top layer above any z-index.
let layer: HTMLDivElement | null = null;

function raise() {
  if (!layer?.isConnected || typeof layer.showPopover !== "function") return;
  try {
    if (layer.matches(":popover-open")) layer.hidePopover();
    layer.showPopover();
  } catch {
    // Popover unsupported or the element is detached; toasts still render in normal flow.
  }
}

/** Shows a request or operation failure that does not belong to a single field. */
export function notifyError(messageKey: string) {
  // The message key doubles as the toast id, so a repeated failure replaces the visible toast.
  toast.error(i18n.t(messageKey), { id: messageKey });
  raise();
}

export function notifySuccess(messageKey: string) {
  toast.success(i18n.t(messageKey), { id: messageKey });
  raise();
}

/** Mount once at the app root. */
export function NotificationLayer() {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    layer = element.current;
    raise();
    return () => {
      layer = null;
    };
  }, []);
  return (
    <div ref={element} className="notification-layer" popover="manual">
      <Toaster position="top-center" closeButton duration={6000}
        toastOptions={{ classNames: { toast: "wallet-toast" } }} />
    </div>
  );
}
