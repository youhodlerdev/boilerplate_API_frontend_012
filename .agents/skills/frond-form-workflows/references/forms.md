# Forms

## Contents

- Ownership boundary
- Lifetime and initialization
- Direct binding and observation
- Dirty, valid, and submittable
- Numeric drafts and computed facts
- Validation authority
- Command preparation and stage isolation
- Submission promises
- Feedback ownership and lifetime
- Private outcomes
- Retry, Edit, and reset
- Verification ownership

## Ownership boundary

Keep editable state in one domain form owned by a workflow Node, because form mechanics and load-bearing async work have different mutation boundaries.

| Owner | Owns | Does not own |
| --- | --- | --- |
| Form | Drafts, focus, blur, touched, dirty, validation, preparation, field/form feedback, local reset, semantic multi-field transitions | Transport, persistence, navigation, analytics, action admission, cancellation, accepted mutation identity |
| Workflow Node | Form lifetime, declared dependencies, external work, admission, cancellation, retry policy, accepted input, request identity, graph result, Resource reconciliation | Field edits, focus, validation paint, local reset |
| Surface | Rendering, direct binding, renderer-local host state, invoking domain-named form commands | Validation policy, domain computation, per-field forwarding APIs, direct submission orchestration |

The renderer-facing command path is Surface → form → workflow Node action → declared dependencies. A driver action consumes prepared input; it does not read or mutate the form.

Put work submitted from a form on that form's workflow Node. An operation outside a form stays with its closest Resource, Service, or domain Node; create an action-owning Node only when those owners do not fit.

Use `nodeSpec` for the workflow role until installed Frond supplies a dedicated
descriptor. This role coordinates dependencies; it does not acquire an external
capability or fetch a canonical query of its own. Return `{}` from acquire only
when no action stages workflow state. Otherwise declare the full result union
and acquire its initial variant; action `ctx.setResult` values must fit that
same result contract.

## Lifetime and initialization

Give each workflow Node incarnation one readonly domain form instance, because separate keys or incarnations cannot share authoritative drafts.

- Construct after the Node's `super()` and pass the typed owner.
- Keep the form on the Node instance, outside its graph result and dependency list.
- Import the owner into the form module as a type to avoid a runtime cycle.
- Register clearing/disposal once with runtime close. Clear before disposal only for a live contract; do not clear a dead form for a stale test reference.
- Let Frond own release. Do not add a disposed flag or another form-release protocol.
- Keep rendering from constructing or replacing the form.

The form is not a global store, projected presentation DTO, or Frond subtype. Reacquiring the workflow after eviction creates a fresh form for the new incarnation.

With `mobx-react-form`, pass definitions, options, plugins, bindings, hooks, and handlers through `super(...)`. Its base may invoke subclass setup during that call, before the owner field exists; setup reads configuration rather than owner state.

Constructor defaults belong to the incarnation. Read changing limits and policy through computed derivations over live typed dependencies. Put identity in the Node key, or perform an explicit domain reset, when a change requires a fresh draft.

Treat external initialization context as context rather than another draft. Reobserving the same context does not restore a value the user edited or removed. A new context may initialize again when the contract permits it; an identity change invalidates context from the prior identity. Dispose any form-owned observation with the form and persist context only when the contract requires persistence.

## Direct binding and observation

Read the workflow Node once in the smallest observing Surface or local form component, because projecting every field adds a second form interface.

Bind values, edits, blur, focus, touch, and immediate validation directly through the form engine. Add a method only for a domain-named command or a semantic multi-field transition.

Use typed form context only for real nested descendants that otherwise need material prop drilling. Prefer existing shared infrastructure, direct named Provider/hook exports, and a Node read outside the generic Provider. A flat form needs no context, render prop, namespace object, or projected props DTO.

Wrap every component that reads observable form state in `observer`. A Provider that only distributes the form reference needs observation only if it also reads observable state.

The form may synchronously read the owner's ready state, declared dependency results, computed facts, and actions. It does not receive a runtime or reach transport, persistence, SDKs, signal publishers, or navigation directly.

## Dirty, valid, and submittable

Keep these facts separate, because a pristine form can be valid and a dirty form can be invalid.

| Fact | Meaning | Use |
| --- | --- | --- |
| Dirty | Current editable values differ from the baseline | Unsaved-change presentation or dismissal confirmation |
| Valid | Current values satisfy field validation | Immediate interaction feedback |
| Submittable | Complete input can be prepared and the workflow admits it | Submission presentation backed by preparation and admission |

A rendered `canSubmit` value does not authorize dispatch by itself. Preparation validates the command again at the async boundary; the workflow enforces admission.

## Numeric drafts and computed facts

Keep editable numeric values as strings, because empty, partial, and temporarily invalid drafts are valid editing states.

Base inputs accept and emit each draft unchanged and exactly once. A numeric keyboard hint does not authorize filtering, key blocking, parsing, or clamping. A specialized field may own those behaviors only through a semantic contract covering paste, deletion, replacement, composition/IME, caret behavior, and intermediate drafts.

Decode at the owning validation or derivation boundary. Keep non-editable arithmetic and comparison facts in the repo's decimal type and expose separate computed formatted strings. Do not calculate from formatted strings, render raw decimal objects, or apply display formatting to ordinary edits.

Keep `mobx-react-form` subclasses in annotation mode: use `makeObservable(this, {getterName: computed})` for zero-argument getters, because decorator metadata conflicts with the base's annotation mode. Use `computedFn` for parameterized observable derivations with consistent argument count. Explain a plain observable derivation's exception adjacent to it; do not add manual caches.

Expose a closed domain union when incomplete input, unavailable policy, and unsupported choices have different meanings. Optional absence is sufficient only for one meaning. Add a computed facts union only when a production consumer renders or branches on it; schema issues already represent validation state.

## Validation authority

Define each field schema once and compose it into every command needing it, because duplicated field and command rules drift.

Use the repo's schema library and canonical scalar schemas. Normalize at the owning validation/preparation boundary rather than copying trimming, casing, and decimal parsing into each form.

Consume the repo's shared schema-to-form adapter and plugin policy when available. Do not copy adapters, add a parallel handwritten validator, interpret schema ASTs, check annotations, or create another validation-policy language.

For `mobx-react-form` VJF integration, shared infrastructure owns the factory and its `[valid, message]` contract. Domain forms consume that configuration; they do not instantiate another VJF policy. Keep the shared decoder's result/error contract unless a consumer owns a semantic conversion; do not add another infrastructure result algebra.

Under collect-all-errors decoding, a later scalar check may still see invalid input after an earlier check failed. Return a schema issue rather than throwing from a repeated parse. Put dependency-aware cross-field constraints on the applicable command schema and return explicit field paths.

Use one closed typed field/error map and the repo's exhaustive matcher to project decode and server issues. Schema helpers accept the closed domain error-code union, because adding an emitted code changes the presentation contract. Keep domain error codes and localization with their owner.

## Command preparation and stage isolation

Give each distinct command a preparation method returning a named success/failure result, because the async boundary needs exact input rather than rendered validity.

Preparation reads all input required by that command, executes canonical decode and normalization, applies its cross-field or dependency-derived constraints, and returns immutable typed input. It does not return `undefined`, `null`, or a boolean to mean invalid.

| Command | Newly editable input | Accepted graph input | Excluded input |
| --- | --- | --- | --- |
| Request email code | Email | None | Verification code |
| Verify email code | Verification code | Accepted email snapshot | Current replacement email draft |
| Resend code | None when reusing accepted input | Accepted email snapshot | Unrelated edited fields |

This stage separation skips unrelated fields, not validation of new command input. Define shared field schemas once and compose them into the appropriate command schemas.

Convert decoded domain values into the transport shape once at the owned submission boundary. Keep readonly typing as the default; use runtime freezing only for a named mutation-prevention invariant. Capture values rather than field references so editing after preparation cannot change them.

## Submission promises

Return the real operation promise through the form's submit binding, because submitting state follows completion only when the binding preserves it.

Name the public callback by domain intent and preserve its receiver with an arrow property or explicit binding. The form's success hook or stage handler performs complete preparation, presents preparation failure without dispatch, returns the action promise, and applies expected outcomes after settlement.

For `mobx-react-form`, default `validateOnSubmit` to true. Follow an explicit
instruction from the user to change this option;
override only the default, not command preparation. A stage may use
`{validate: false}` only when its handler prepares every new input required by
that stage and presents failure. Resend/retry may instead reuse accepted frozen
graph input without rereading drafts.

Avoid pending placeholders and raw library handlers that discard completion. A browser handler prevents default and settles through the same bridge after runtime failure handling. Expected domain rejection resolves through typed feedback; cancellation and unexpected defects keep their Frond handling.

## Feedback ownership and lifetime

Expose ready-to-render field/form feedback from the form, because a Surface does not own issue interpretation or replacement copy.

The workflow Node projects typed backend validation into closed domain issues; the form owns field/form placement and localization. The Surface passes feedback directly to controls rather than inspecting codes or substituting hard-coded text.

Preserve typed backend field paths, labels, and parameters at the transport boundary. Recognized values map to domain issues; unknown values map to an explicit generic issue. A backend label is not a translation key, and assigning a label to a field requires an explicit domain contract.

Let feedback expire at its owning scope. A form-level issue may clear when any
draft field changes. A field-level issue survives unrelated edits and clears
when its field changes or an explicit reset occurs. Blur validation, background
calculation, and preview recalculation are not edits.

Keep backend feedback in form-owned semantic state when the form engine's validation cycle cannot preserve that lifetime. A form-wide change hook does not deep-reset field validation.

Keep channels distinct: preparation issues belong to the form; expected correction issues arrive as typed outcomes; retry disposition and accepted mutation state belong to the workflow Node; cancellation remains cancellation; unexpected defects remain operation failures. A declared general rejection notification belongs to the graph outcome and does not depend on whether local feedback has field or form scope.

Classify errors after the canonical transport transformer restores the generated error shape. Fix deserialization at that boundary; do not parse raw response envelopes in a form or workflow classifier to recover metadata.

## Private outcomes

Store an awaited outcome in the form only when it is private to that form, because another graph consumer would otherwise depend on hidden editable state.

A private fee preview may be applied after awaiting a workflow action, through
the form engine's mutation boundary and after supersession checks. The driver
action performs the external work and does not make the form edit.

For latest-input work, the workflow cancels superseded operations before
dispatching the next prepared snapshot. Do not queue obsolete fee previews or
move debounce state into a Resource.

Promote an outcome to graph state when another graph consumer needs it. Keep one
owner: do not mirror a fee preview, accepted submission, retry disposition, or
request identity in both the form and graph result.

## Retry, Edit, and reset

Keep the form as the renderer-facing command owner while leaving accepted intent and retry identity with the workflow Node.

- Retry invokes graph work using the exact captured input and request identity, without reading fields again.
- Edit invokes a domain-named action only when graph-owned intent or disposition needs discarding; after settlement, the form clears applicable feedback. This transition performs no external I/O.
- A reset that only restores drafts and validation stays synchronous in the form.
- Name graph actions after domain changes, such as discarding submission intent, rather than generic form or host mechanics.

Use a submission lock for an integrity constraint, not as a catch-all error response. Keep any required attempt state and lock projection with the workflow Node; do not mirror its phases in the form or introduce a generic attempt base class.

## Verification ownership

Test pure preparation and feedback without a runtime when no graph behavior is involved. Prove snapshot independence by editing fields after preparation and observing unchanged prepared input.

Use one submission connection to prove exact prepared input and real promise completion. For staged forms, also prove unrelated fields do not block the command and invalid required stage input cannot reach its action.

Start graph tests from prepared fixtures on the Frond harness with declared dependency overrides. Keep admission, cancellation, commits, sequencing, retry identity, and distinct lifecycle policy in that suite; do not repeat their matrix through form interactions.

A constructor alone creates no form-incarnation test obligation. Test additional form-owned release behavior only when it has a consumer-visible contract. Test shared typed form-context infrastructure once at its owner. Add host/browser evidence only for a distinct rendering, keyboard, focus, or routing contract.
