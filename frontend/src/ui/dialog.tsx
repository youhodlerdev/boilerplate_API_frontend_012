import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { createContext, useContext, useLayoutEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Actions } from "./actions";
import { cn } from "./cn";
import { IconButton } from "./icon-button";

/*
 * The one dialog engine of the wallet (Radix Dialog): focus trap and return, Escape and outside
 * click dismissal, nested dialogs, `role="dialog"` named by its title. Use `ModalForm` for the
 * standard shell; compose the parts below only for a layout ModalForm cannot express.
 */
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const sheet = "max-[680px]:top-auto max-[680px]:mx-auto max-[680px]:my-0 max-[680px]:w-full max-[680px]:max-w-full max-[680px]:max-h-[calc(100dvh-16px)] max-[680px]:rounded-[20px_20px_0_0] max-[680px]:border-b-0";

export type DialogSize = "default" | "narrow";
export type DialogTone = "default" | "brand";

export function DialogContent({ className, children, size = "default", tone = "default", ...props }: ComponentProps<typeof DialogPrimitive.Content> & {
  /** `default` 520px; `narrow` 438px for a short decision such as "Verification required". */
  size?: DialogSize;
  /** `brand` puts the title on the dark brand surface. */
  tone?: DialogTone;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className="fixed inset-0 z-50 bg-[#062b4766] backdrop-blur-[4px]" />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-tone={tone}
        aria-describedby={undefined}
        className={cn(
          // Centred like a native modal <dialog>: no transform, so text stays on whole pixels.
          "fixed inset-0 z-50 m-auto flex h-fit flex-col overflow-hidden rounded-dialog border border-line bg-white text-ink shadow-[0_24px_90px_#142e3140] outline-none [--dialog-inset:clamp(18px,3vw,28px)]",
          "w-[min(520px,calc(100vw-40px))] max-h-[calc(100dvh-48px)]",
          // On phones the dialog becomes a bottom sheet; a narrow one keeps its width there.
          sheet,
          size === "narrow" && "w-[min(438px,calc(100vw-32px))] max-[680px]:w-[min(438px,calc(100vw-32px))]",
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ icon, title, tone = "default", closeLabel, className }: {
  icon?: ReactNode;
  title: ReactNode;
  tone?: DialogTone;
  /** Omit for a required decision whose escape action is in the footer. */
  closeLabel?: string;
  className?: string;
}) {
  const brand = tone === "brand";
  return (
    <div
      data-slot="dialog-header"
      className={cn(
        "flex flex-none items-center gap-3 border-b border-line px-[var(--dialog-inset)] py-4 max-[680px]:py-3",
        brand && "relative isolate grid grid-cols-[1fr_auto] gap-4 border-0 bg-[image:var(--brand-surface)] py-6 text-white before:absolute before:inset-0 before:-z-10 before:bg-[image:var(--contour)] before:mask-[linear-gradient(100deg,transparent_12%,#000)] before:content-[''] max-[680px]:py-6",
        className,
      )}
    >
      {icon && (
        <span
          aria-hidden="true"
          className={cn(
            "grid h-10 flex-[0_0_40px] place-items-center rounded-[12px] bg-[image:var(--brand-surface)] text-accent-highlight",
            brand && "size-11 border border-[#ffffff38] bg-[#ffffff13] bg-none text-accent-highlight",
          )}
        >
          {icon}
        </span>
      )}
      <DialogPrimitive.Title
        className={cn(
          "text-[21px] font-[600] leading-[1.2] tracking-[-.035em] [overflow-wrap:anywhere] max-[680px]:text-[19px]",
          // tailwind-merge drops line-height with a new font size, so restate it.
          brand && "col-span-full text-[27px] leading-[1.2] text-inherit max-[680px]:text-[27px]",
        )}
      >
        {title}
      </DialogPrimitive.Title>
      {closeLabel && <DialogPrimitive.Close asChild>
        <IconButton
          label={closeLabel}
          showTooltip={false}
          variant={brand ? "inverse" : "soft"}
          size={brand ? "md" : "lg"}
          className={cn("ms-auto", brand && "size-9 self-start [grid-area:1/2]")}
        >
          <X size={20} />
        </IconButton>
      </DialogPrimitive.Close>}
    </div>
  );
}

/** The scrolling content area under the header. */
export function DialogBody({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      className={cn(
        "min-h-0 scroll-p-3 overflow-auto overscroll-contain px-[var(--dialog-inset)] pt-[22px] pb-[var(--dialog-inset)] max-[680px]:pb-[calc(20px+env(safe-area-inset-bottom))]",
        className,
      )}
      {...props}
    />
  );
}

/** Actions at the end of a dialog body: Cancel / Back first, the primary action last. */
export const DialogFooter = Actions;

type Appearance = { tone?: DialogTone; size?: DialogSize };
const AppearanceContext = createContext<((appearance: Appearance | null) => void) | null>(null);

/**
 * Lets content change the shell of the ModalForm it is rendered in, while it is mounted. A
 * verification gate inside an operation form uses `{ tone: "brand", size: "narrow" }`.
 */
export function useDialogAppearance(appearance: Appearance) {
  const request = useContext(AppearanceContext);
  const { tone, size } = appearance;
  useLayoutEffect(() => {
    request?.({ tone, size });
    return () => request?.(null);
  }, [request, tone, size]);
}

export type ModalFormProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  icon?: ReactNode;
  size?: DialogSize;
  tone?: DialogTone;
  /** While false, Escape, an outside click and × do nothing, e.g. during a submission. */
  dismissible?: boolean;
  children: ReactNode;
  className?: string;
};

/**
 * The standard modal shell: overlay, header with icon, title and ×, then a scrolling body.
 * The parent owns `open`; the form inside owns data, validation and the mutation, and its
 * actions (`DialogFooter`) close the modal through `onOpenChange(false)`.
 */
export function ModalForm({ open, onOpenChange, title, icon, size, tone, dismissible = true, children, className }: ModalFormProps) {
  const { t } = useTranslation();
  const [requested, setRequested] = useState<Appearance | null>(null);
  const shellTone = requested?.tone ?? tone;
  return (
    <Dialog open={open} onOpenChange={(next) => { if (next || dismissible) onOpenChange(next); }}>
      <DialogContent
        size={requested?.size ?? size}
        tone={shellTone}
        className={className}
        // Radix listens during capture. Handle Escape after the focused control so a picker
        // can consume it and a nested dialog closes only its own layer.
        onEscapeKeyDown={event => event.preventDefault()}
        onKeyDown={event => {
          if (event.key !== "Escape" || !(event.target instanceof Element) ||
              event.target.closest('[role="dialog"]') !== event.currentTarget) return;
          event.stopPropagation();
          if (dismissible) onOpenChange(false);
        }}
      >
        <DialogHeader icon={icon} title={title} tone={shellTone} closeLabel={t("Close")} />
        <AppearanceContext.Provider value={setRequested}>
          <DialogBody>{children}</DialogBody>
        </AppearanceContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
