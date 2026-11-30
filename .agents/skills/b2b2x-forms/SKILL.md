---
name: b2b2x-forms
description: Conventions for building or reviewing forms in the B2B2X client wallet — sign-in and registration, profile and verification forms, account creation, recipients, and money operations (deposit, withdraw, exchange, transfer). Use when adding a form, moving one into frontend/src/forms, deciding its props and data loading, validating with zod, entering amounts, submitting a mutation with preview and confirmation, or refreshing data afterwards.
---

Forms use `mobx-react-form` with zod schemas and live in `frontend/src/forms/`. Shared wallet data follows `b2b2x-frond-data`; selectors follow `b2b2x-combobox`.

## Layout

```text
frontend/src/forms/
  core/                  # FormBase, Form, useFormState, field components
  {Action}{Entity}Form/
    index.tsx            # observer component: renders fields, reads form state
    state.ts             # zod schema + {Action}{Entity}FormState extends FormBase
```

Name components `{Action}{Entity}Form` and state classes `{Action}{Entity}FormState` (`CreateAccountForm`, `CreateAccountFormState`). [CreateAccountForm](../../../frontend/src/forms/CreateAccountForm/) is the reference.

Migration status: forms not yet moved still use `ValidatedForm` from [FormValidation.tsx](../../../frontend/src/FormValidation.tsx). When moving one, move it whole, keep its visible behavior and e2e selectors, and delete the old component in the same change.

## State class

- Extend [FormBase](../../../frontend/src/forms/core/FormBase.ts) with `FormBase<typeof schema, Args>`. Pass the schema, the field setup (`label` as an English translation key, initial `value`) and `args` to `super`.
- The zod schema is the only validation source. Every message is an English key from [messages.ts](../../../frontend/src/locales/messages.ts) with a Spanish entry (`"This field is required."`). Trim and normalize in the schema; `submitValid` receives the parsed output.
- `submitValid(values)` is the single command. It sets `apiError` through `setApiError`, sends the request, refreshes affected data and then calls the completion callback from `args`. `mobx-react-form` keeps `submitting` true until it settles, so do not add a separate busy flag.
- Keep request details in the state class: CSRF from `args`, an idempotency key per attempt for creates and money commands (reuse it when the same input is retried after an ambiguous failure, see `CreateAccountFormState`), and `errorText(error)` for `apiError`. Branch on `RequestError.code`, never on message text.
- Extra UI state that is part of the form (current step, preview, selected rail) is a MobX `observable` on the class, not React state. Do not expose it through class getters: mobx-react-form evaluates getters while its constructor runs, before subclass fields exist, and caches them. Read the observable field directly or use a method. Purely visual state (an open popover) can stay in the component.
- Use `AbortController` for loads the form starts; never request counters or generation ids.

## Component

- Wrap the component in `observer` and create the state with `useFormState(() => new XFormState(args))`; it is created once and disposed on unmount. Because of that, wrap every callback passed into the state with `useLatestCallback`, and read changing values (session, CSRF, URL params) at call time, never from the first render.
- Render inside `<Form form={form}>`. It prevents native validation, validates every field on submit and focuses the first invalid control.
- Use the shared field components from [fields.tsx](../../../frontend/src/forms/core/fields.tsx) (`TextField` with an optional `hint`, `PasswordField`, `PickerField`, `CountryField`). They keep the label-wrapped markup, `aria-invalid`, `aria-describedby` and translated errors. Add a new field component there (password, picker, amount) instead of binding inputs inside a form.
- Validation runs when a field is left, then on every change after a submit. Field errors render under their field; keep input after a failure and clear only secrets with `clearSecrets`.
- Request and operation failures that do not belong to one field are toasts: `setApiError(failureText(error))` (from `data/DataBoundary.tsx`, which unwraps Frond action failures) in the state class, or `notifyError(key)` from [notifications.tsx](../../../frontend/src/notifications.tsx) outside forms. Do not render error boxes inside forms. When the API names a field, put the message on that field with `field.invalidate(message)` instead.
- Disable the submit button and dismissal while `form.submitting`; label it with a progress text.
- Props are identifiers and callbacks. Read data with `useNode` on the Frond nodes in `frontend/src/data/` (see `b2b2x-frond-data`) and pass it to the state as args; do not mirror loaded data into the form.
- The state submits through a node action passed in its args (for example `ClientAccounts.actions.create`, `SessionNode.actions.signIn`), never through `api()`. The action carries CSRF itself; the state keeps the idempotency key for a retry of the same values.

## After success

The action commits its own node before resolving (the account list after creating an account). Refresh every other node the mutation can change (the account's balances and history after an operation) before the completion callback and navigation. Do not rely on a reload or remount.

## Money

- Amounts are exact decimal strings from input to request: no `Number`, `parseFloat` or floating-point controls. Validate and compare with `decimalUnits` from `shared/validation.ts` inside the zod schema (refine with the available balance and limits from args); display with `exactAmount`.
- Up to 18 decimal places; normalize the decimal comma to a dot in the schema. Max inserts the exact available or capped value. Do not reformat while typing.
- Money operations go preview → review → confirm. Review shows exactly what confirm sends. Any change to amount, asset, network, destination or target discards the preview. An operation with an unknown outcome stays resumable through pending intents; never resubmit it as a new command.
- Gate submission on verification and capabilities before the user fills the form and show the reason inline.

## Mutation contract

Before adding or changing a mutation, read the current public API documentation and the BFF route in `backend/` to record what it changes and which modes affect the outcome. Refresh exactly those resources and test success, a validation error and an ambiguous failure.

## Verification

- Cover the form in `tests/e2e/wallet.spec.ts` with routed fixtures: validation without a request, the submitted body, error display with preserved input, the refreshed view after success. Unit-test non-trivial schemas and state classes in `tests/unit/`.
- Run `npm run typecheck`, `npx vitest run`, `npm run build`, then `npx playwright test` (e2e serves the built `dist/`).
- Check visible changes in the browser at desktop and mobile widths, including keyboard focus and the error state. Report the main chunk gzip size when adding form dependencies.

## Review checklist

- [ ] Lives in `forms/{Action}{Entity}Form/` with `index.tsx` and `state.ts`; old component removed.
- [ ] Zod schema is the only validation; messages are translated keys.
- [ ] Command, CSRF, idempotency key and error mapping are in the state class; no separate busy flag.
- [ ] General failures are toasts; field failures are under the field; no error boxes inside the form.
- [ ] Component is an `observer` using `useFormState`, `Form` and shared field components.
- [ ] Shared resources refreshed before the completion callback and navigation.
- [ ] Money stays exact strings; review shows exactly what confirm sends; changes discard the preview.
- [ ] New strings exist in English and Spanish; e2e selectors unchanged or updated with the test.
