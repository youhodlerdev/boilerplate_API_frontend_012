---
name: b2b2x-ui-primitives
description: Use the shared UI primitives in frontend/src/ui when adding or changing buttons, icon buttons, tooltips, status badges, dialogs and modals, panels, inline errors and notices, loading placeholders or form field parts in the B2B2X client wallet, and when reviewing UI consistency. Examples - add a Refresh icon button, show an account status, open a confirmation dialog, wrap a form in a modal, show a load error with Retry.
---

# Shared UI primitives

**Rule: before writing a control, a status pill, a card or a modal, use the primitive in
`frontend/src/ui/`.** If it is almost right, add a variant or prop to it; never copy its
classes into a screen. The same intent must look and behave the same on every screen.

The primitives are Tailwind v4 + shadcn-style components (`class-variance-authority`,
`tailwind-merge`, Radix Dialog and Slot). Import each from its own file, e.g. `import { Button } from "./ui/button"`.

## Catalog

| Primitive | Use for | File |
|---|---|---|
| `Button` | Every text action. `variant`: `primary` (the one main action of a group), `secondary` (Cancel, Back, Close, alternatives), `lime` (call to action on the dark brand surface), `text` (quiet inline action: Refresh, Show hidden assets). `size`: `md`, `sm` (compact toolbars and rows), `page` (a page heading's action, compact on phones). `asChild` renders a router `Link` or `<a>` with button styling | `ui/button.tsx` |
| `IconButton` | Every icon-only action. `label` is required: it is the accessible name and the tooltip. `tooltip` overrides the text (say why it is disabled), `tooltipAlign="end"` for the last control in a row; `showTooltip={false}` only where a visible label sits next to it. `variant`: `ghost` (toolbar, header), `outline` / `primary` (round operations in list rows), `secondary` (operations in table rows), `soft` / `inverse` (dialog ×). `size`: `xs` 30, `sm` 33, `md` 38, `lg` 40, `xl` 44 (header) | `ui/icon-button.tsx` |
| `Tooltip` | A hover and keyboard-focus hint (`data-tooltip`, pure CSS in `ui/tooltip.css`) for a single child, including a disabled one. `align="end"` opens inward for the last control in a row; `side="bottom"` opens below for a control on the top edge of a container that clips (`overflow: hidden`); `tone="inverse"` on the dark brand surface. Visual only: the child still needs its own accessible name. No tooltip on touch devices | `ui/tooltip.tsx` |
| `Badge` | Statuses. `variant="pill"` (default) with `tone` `neutral` / `success` / `warning` / `danger` / `info` and optional `dot`; `variant="text"` for a dot-and-text line in a summary. Use `operationStatusTone(status)` for API operation statuses and `accountStatusTone(status)` for account status lines | `ui/badge.tsx` |
| `ModalForm` | The standard modal: `{ open, onOpenChange, title, icon?, size?: "default" \| "narrow", tone?: "default" \| "brand", dismissible? }`. The parent owns `open`; the form inside owns data and the mutation and closes through `onOpenChange(false)`. `dismissible={false}` blocks Escape, outside click and × during a submission | `ui/dialog.tsx` |
| `Dialog`, `DialogContent`, `DialogHeader`, `DialogBody`, `DialogFooter`, `DialogClose` | Lower-level parts of the same Radix engine, for a layout `ModalForm` cannot express. Content can switch the shell with `useDialogAppearance({ tone: "brand", size: "narrow" })` while it is mounted (the verification gate does) | `ui/dialog.tsx` |
| `Actions` (= `DialogFooter`) | A row of actions under a form, result or dialog body. `align`: `end` (default), `start`, `stretch`. Inside a dialog on phones its buttons grow to 44px touch targets | `ui/actions.tsx` |
| `Panel`, `PanelHeader`, `PanelTitle`, `panelClass` | A white bordered card. Use `asChild` to keep a semantic `<section>` / `<article>`; `panelClass` only for a conditional card class | `ui/panel.tsx` |
| `Callout`, `CalloutAction` | An inline message about the surrounding content. `tone="error"` (default, `role="alert"`) for a failed load or submit, `tone="notice"` (pass `role="status"`) for neutral information. Put Retry in `CalloutAction` | `ui/callout.tsx` |
| `Skeleton` | A loading placeholder sized with utilities; hidden from assistive technology | `ui/skeleton.tsx` |
| `Field`, `Label`, `Hint`, `FieldError`, `Input`, `inputClass` | Appearance-only field parts. Form state, validation and submission belong to `frontend/src/forms` (see `b2b2x-forms`); link parts with `id`, `aria-describedby` and `aria-invalid` | `ui/field.tsx` |
| `cn` | Join classes; later Tailwind utilities override earlier ones. Register new named tokens in it | `ui/cn.ts` |

`WalletDialog` (`WalletActions.tsx`) is a thin wrapper over `ModalForm` for dialogs that are
open while mounted; new modals use `ModalForm` with an explicit `open` state.

## Buttons and actions

- One primary action per group. Order: Back / Cancel / Close first, an optional secondary
  action, the primary or destructive action last.
- Cancel and Go back are `secondary`, `type="button"`. A `Button` without `type` submits its
  form, like a native button; set `type="button"` on every non-submit action inside a form.
- Put icons directly inside `Button` / `IconButton`; they own the gap and keep icons from
  shrinking. Mark decorative icons `aria-hidden`.
- Keep related buttons the same size. Do not override colours or heights per screen; add a
  variant or size to the primitive instead.

## Styling model

- Tokens live once in `frontend/src/index.css` (`:root`) and are exposed to Tailwind with
  `@theme inline`: colours `forest`, `forest-hover`, `ink`, `muted`, `line`, `surface`,
  `surface-soft`, `page`, `focus`; radii `rounded-control` (7px), `rounded-callout` (8px),
  `rounded-panel` (18px), `rounded-dialog` (22px). The root font size is 14px, so spacing is
  `--spacing: 4px` (`p-4` = 16px) and font sizes are explicit (`text-[13px]`).
- Cascade layers: `theme` < `legacy` < `components` < `utilities`. All older screen CSS
  (`App.css`, `wallet.css`, `profile.css`, ...) and the element resets are in `@layer legacy`,
  so a utility on a primitive always beats a legacy rule. `components` holds the few rules a
  primitive cannot express as utilities (the tooltip). Tailwind's preflight is not loaded.
  A new CSS file must be wrapped in a layer; unlayered CSS would beat every utility.
- A legacy rule can no longer change a primitive's size, padding, colour or border. When a
  screen needs a different look, pass utilities through `className` (`cn` resolves the
  conflict), or add a variant. Layout-only legacy rules (margins, flex, grid placement) may
  target primitives through `[data-slot="button"]`, `[data-variant="text"]`,
  `[data-slot="dialog-body"]` and similar attributes.
- The `.button`, `.text-button`, `.error-box`, `.notice`, `.wallet-form-actions`, `.field-hint`
  and `.field-error` legacy classes remain only for markup that has not moved yet (`frontend/src/forms`, `FormValidation.tsx`,
  the signed-out shell). Do not use them in new code.

## Dialog engine

All modals run on Radix Dialog through `ModalForm`: focus trap and return, Escape and outside
click dismissal of the top layer only, nested dialogs, `role="dialog"` named by its title.
The page scroll lock is a CSS rule in `index.css` (and `App.css` keeps the desktop `main`
scroll container still); `react-remove-scroll` is aliased to
`ui/remove-scroll.tsx` in `frontend/vite.config.ts` because its injected `<style>` violates
the Content-Security-Policy (`style-src 'self'`). Do not add `style-src 'unsafe-inline'`.

## Check before you finish

Compare the changed surface with an equivalent screen at desktop and phone width, including
hover, keyboard focus, disabled and error states. Icon-only controls need a name and a
tooltip. Run `npm run typecheck`, `npm run build` and the Playwright suite.

```sh
rg -n 'className="(button|text-button|icon-button|panel|error-box|notice)\b' frontend/src --glob '!**/forms/**'   # expect only the signed-out shell in App.tsx
rg -n '<dialog\s|showModal\(' frontend/src   # expect none
```
