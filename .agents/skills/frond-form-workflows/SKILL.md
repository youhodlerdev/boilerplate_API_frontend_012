---
name: frond-form-workflows
description: >-
  Defines graph-owned forms with direct field binding, validation, immutable
  command preparation, and async action feedback. Applies to form lifetime,
  staged submissions, fee previews, saves, validation adapters, and MobX form
  derivations.
metadata:
  ui-vault-group: frond
---

# Frond form workflows

## Authority and scope

This skill owns forms, command preparation, and application workflow outcomes.
The owning node's actions, cancellation, lifecycle, and React consumption are
framework mechanics: check them against the installed `@frondruntime/*` types
and source. The `frond-node-mechanics` skill owns how a Node uses the
descriptor and driver contract, and the `frond-app-composition` skill's
react-consumption reference owns React hook selection.

## Ownership and lifetime

- Keep the repo's form engine, schema library, and decimal library. The form owns
  editable state, validation, preparation, and expected feedback; Frond owns
  load-bearing async work.
- Give each form-owning workflow Node one domain form instance in a readonly
  field per incarnation. The form is not a dependency, global store, result,
  presentation DTO, or new Frond subtype.
- Use `nodeSpec` for that workflow role until installed Frond supplies a dedicated
  descriptor. Acquire returns the smallest real ready result; `{}` is sufficient
  when only the form exists and no action stages workflow state. If actions use
  `ctx.setResult`, declare the full workflow result union and acquire its
  initial variant. Keep the form on the node instance.
- Construct after the node's `super()`, pass the typed owner to the form, and
  register clearing/disposal once with its runtime-close lifetime. Use a
  type-only owner import from the form module to avoid a runtime cycle.
  Pass a single typed node directly; do not wrap it in a dependency bag.
  Do not add a manual disposed flag or second form-release protocol.
- Constructor defaults are incarnation defaults. Read changing constraints from
  live typed dependencies through computed derivations. Put identity in the node
  key or perform an explicit reset when a change requires a fresh form.
- With `mobx-react-form`, supply definitions, options, plugins, bindings, hooks,
  and handlers to `super(...)`. Subclass setup may run during that call before
  the owner field exists; setup does not read the owner.

## Direct form binding

- The smallest observing Surface or local form component reads the workflow Node
  once and binds controls directly to its form. Keep edits, focus, blur, touch,
  and display validation synchronous through the form API.
- Add typed form context only for real nested descendants requiring shared access.
  Prefer existing shared context infrastructure, direct named Provider/hook
  exports, and the Node read outside the generic Provider. Flat forms need no
  context, render prop, namespace object, or projected props DTO.
- Wrap each component reading observable form state in `observer`. A context
  Provider needs observation only if it reads observable state itself.
- Keep one copy of each editable fact. Do not add one getter, setter, blur
  method, or Frond action per field. A form method earns its place as a semantic
  multi-field transition or a domain-named command.
- The form may read its owner's ready state, declared dependency results,
  computed facts, and actions. It does not receive a runtime or call transport,
  persistence, SDKs, signal publishers, or navigators directly.

## Observable derivations and numeric drafts

- Keep `mobx-react-form` subclasses in annotation mode: its base initializes with
  annotation-based `makeObservable`, so decorator metadata in that inheritance
  chain is incompatible. Annotate zero-argument getters with
  `makeObservable(this, {canSubmit: computed})` rather than `@computed`.
- Use `computedFn` for parameterized observable derivations with consistent
  argument count. A plain observable derivation has an adjacent reason explaining
  why observation or memoization is inappropriate. Do not add manual caches.
- Keep editable numeric drafts as strings so empty, partial, and temporarily
  invalid input survives. Decode once at validation or the owning derivation.
  Keep non-editable arithmetic/comparison facts in the repo's decimal type and
  expose a separate computed formatted string for display.
- Do not calculate from formatted strings, render raw decimal objects, or rewrite
  a draft with display formatting during ordinary edits.
- When incomplete/unavailable states have different behavioral meanings, expose
  a closed domain union carrying the reason. Optional absence suits one meaning;
  incomplete user input does not throw an impossible-invariant error.

## Validation authority

- Define each field schema once and compose it into every command needing it,
  including that command's cross-field constraints. Reuse the repo's canonical
  scalar schemas rather than local trimming, casing, or decimal parse filters.
- Keep normalization at the owning validation/preparation boundary. A numeric
  keyboard hint does not authorize character filtering. Base inputs accept and
  emit the draft string unchanged and exactly once.
- Specialized masking, parsing, clamping, or character restrictions need a
  concrete semantic field contract preserving paste, deletion, replacement,
  composition/IME, caret behavior, and intermediate drafts.
- Use the repo's shared schema-to-form adapter and plugin policy when available.
  Do not copy adapters or create a parallel handwritten validator, schema-AST
  interpreter, annotation checker, or second validation-policy language.
- For `mobx-react-form` VJF integration, keep the factory and its `[valid, message]`
  contract in shared infrastructure; domain forms consume that infrastructure
  instead of constructing another VJF policy.
- Project decode/server issues through one closed typed field/error map with
  exhaustive handling. Domain owners retain error codes and localization.
  Schema helpers accept the closed error-code union rather than open strings.
- Under collect-all-errors decoding, later scalar checks may receive invalid
  input after earlier checks fail. Return schema issues instead of throwing from
  a repeated parse. Put dependency-aware cross-field policy on the applicable
  command schema and report explicit field paths.
- Schema issues are validation state. Add a separate computed facts union only
  when a production consumer actually branches on or renders it.
- Expose ready-to-render field/form feedback. A Surface passes it directly to the
  control rather than interpreting codes and substituting hard-coded text.

## Prepared command boundary

- Give each distinct command a preparation method. Validate its complete input
  and return a named success/failure result rather than `undefined` or a rendered
  `isValid`/`dirty` flag. Unrelated stage fields do not block that command.
- Capture immutable typed input before starting async work. Later edits cannot
  change that input. Convert decoded values to the transport shape once at the
  owned submission boundary.
- Driver actions consume prepared input and declared dependencies. They do not
  reread or mutate the form. Submission, fee preview, mutation, persistence,
  navigation policy, and dependency sequencing belong to the graph owner.
- The form maps expected action outcomes to errors, reset, or private editable
  transitions after settlement. Unexpected defects remain Frond operation
  failures; cancellation remains cancellation rather than expected rejection.
- A private outcome such as a fee preview may be stored in form state after
  await, through the form engine's mutation boundary and after supersession
  checks.
  Check that the outcome still belongs to the form's current prepared input;
  this guards later draft edits, not operation cancellation. Do not recheck the
  driver's abort signal after signal-aware work.
  Promote it to graph state only when another graph consumer needs it; do not
  mirror it in both owners.

## Submission promises and admission

- Name renderer callbacks by domain intent and preserve their receiver with an
  arrow property or explicit binding. A generic submit alias adds no domain policy.
- Return the real action promise through the form submit binding so submitting
  state follows actual completion. Avoid pending placeholders and raw form-library
  handlers that discard the promise. The browser handler prevents default and
  settles through the same bridge after runtime failure handling.
- Default `validateOnSubmit` to true when using `mobx-react-form`. Follow an
  explicit instruction from the user to change
  this option; override only the default, not command preparation. A stage may
  bypass whole-form validation only when preparation validates all new input
  for that command and presents preparation failure. Resend/retry may instead
  use accepted frozen graph input without rereading drafts.
- Reject duplicate writes when overlapping submission violates the contract.
  For latest-input work, the workflow cancels superseded operations before
  dispatching the next snapshot and checks supersession before private form edits.
  Do not queue obsolete fee previews or move debounce state into a Resource.
- Expected rejection resolves through typed feedback. Preserve cancellation and
  runtime reporting rather than swallowing every rejected action promise.

## Verification ownership

Test pure preparation and feedback without a runtime when no graph behavior is
involved. Prove draft independence by editing fields after preparation. One
submission connection proves the exact prepared input and real promise, including
stage isolation when present.

Test graph execution from prepared fixtures on the Frond harness. Keep admission,
cancellation, commits, sequencing, and distinct lifecycle policy there rather than
repeating their matrix through the form. Add host/browser evidence only for a
distinct keyboard, rendering, or routing contract. A constructor alone creates
no form-incarnation test obligation.

## References

- For worked ownership, binding, preparation, action, and MobX derivation examples, read [references/examples.md](references/examples.md).
- For form lifetime, staged validation, submission promises, and feedback ownership, read [references/forms.md](references/forms.md).
- For admission, cancellation, remote acceptance, retry identity, reconciliation, and host handoffs, read [references/load-bearing-workflows.md](references/load-bearing-workflows.md).
