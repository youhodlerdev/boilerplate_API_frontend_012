---
name: frond-resource-models
description: Defines Frond Resource query identity, atomic commits, live data, persistence, and observable response models. Applies to query replacement, typed transport consumption, serializr hydration, and runtime-dependent presentation.
metadata:
  ui-vault-group: frond
---

# Frond Resource models

## Scope

Resources own application data and commit policy. Drivers, argument updates,
result commits, and Live mechanics are framework mechanics: the installed
`@frondruntime/*` types and source own them. The `frond-node-mechanics` skill
owns how a Node uses the descriptor and driver contract. A rule labelled "Frond 0.5:" or "Frond 0.6:" differs between those releases; an unlabelled rule holds for both.
Keep the type carrier, node class, and static spec together.

## Typed acquisition

- Declare capabilities as graph dependencies. Call the canonical typed client
  directly and forward `ctx.signal` through its native cancellation option.
  Do not add post-await abort checks for work already receiving that signal;
  Frond owns interruption and staged commits.
- Trust generated typed output. Decode at the owning untyped ingress; add
  semantic validation only for an explicit domain invariant. Avoid copied DTOs,
  procedure-name unions, and reconstructed transport errors.
- When the server contract lives outside the repository, its responses are
  untyped ingress even behind generated client types, because the server can
  change independently. Parse each response once at the owning response
  boundary, before hydration.
- Return hydrated models or narrow domain values directly. Keep commands on
  `actions`; proxy holders and pass-through result getters add another authority.
- Keep results ready-domain-only. Frond supplies pending, failure, and validity.
  An `available`/`not-found` ready union needs an explicit domain contract;
  arbitrary acquisition failure does not become an empty collection.

## Identity and query control

- Key by identities that must coexist. Use a singleton for one current list or
  query; detail Resources normally key by entity identity. Filters, pagination,
  sort, and visible range do not automatically define new identities.
- Project identity fields explicitly into structured keys. Passing complete args
  lets a later query-control field change identity accidentally.
- Normalize identity once at untyped ingress. Canonical typed callers pass it
  unchanged; avoid alternate casing, lookup fallbacks, and per-node parsers.
- For caller-owned inputs on one identity, use installed `updateArgs` only while
  declared dependency identities stay fixed. It changes request args, not the
  domain acceptance protocol or Live demand.
- When the Resource owns accepted query policy, expose a domain-named action
  that loads prepared input and commits query and response together. Other graph
  owners call that action instead of exposing runtime handles or copying results
  into a controller.
- A singleton owns one current query. Concurrent independently retained queries
  require distinct stable keys rather than competing writes to one singleton.
- For explicit Apply, draft filters stay in the form; accepted filters and rows
  stay in the Resource result. Pending, failed, and cancelled replacements retain
  the accepted pair while the same ready incarnation remains valid.

## Commit and retention

- Acquire returns the complete initial value. Refresh stages replacement through
  `ctx.setResult`; its return value is not a replacement. Action return values
  are caller output and do not commit the result.
- During same-incarnation background refresh, Frond retains the previous ready
  result while pending and after failed or cancelled staged replacement. Preserve
  that behavior: do not clear the result first or mutate the committed model
  while constructing its replacement.
- Retention is not a promise across expiration, eviction, dependency invalidation,
  runtime closure, or new identity. Expired results are not publicly readable
  merely because their objects exist internally. Follow installed validity and
  readiness policy instead of serving them through a parallel cache.
- `updateArgs` can expose new request args before response commit. Keep the
  accepted selector in the result when consumers require query/response agreement.
  Verify installed failure/cancellation semantics before promising args rollback;
  result retention alone does not establish that stronger guarantee.
- Replace complete snapshots by default. Preserve model identity only for a
  proven consumer/performance contract with atomic patch policy. Frond patches
  of class instances require its non-plain clone opt-in; mutating a live class
  instance before success bypasses rollback.

Use the refresh driver for fetch-only work; do not add `refetch` or `reload`
actions or getters. React uses `useNodeControls(Spec, args).refresh()` from
`@frondruntime/react`; tests use `harness.node(Spec, args).refresh()`.
A resynchronization the Resource starts itself after a Live gap follows "Gap
recovery" in [live-resources.md](references/live-resources.md#gap-recovery).

## Mutations and reconciliation

- Place a query-family mutation on its Resource, form orchestration on the
  form-owning Node, and unrelated coordination on its workflow owner. A read and
  related mutation do not require separate forwarding Nodes.
- Commit the complete authoritative mutation response when it supplies the next
  snapshot. Do not refetch the same state just to recover it again.
- Define cross-Resource reconciliation at the workflow requiring it. Dependency
  edges do not imply refresh propagation. A failed follow-up refresh retains
  that Resource's prior ready snapshot and does not undo remote mutation success.
- Classify transport failure once at its boundary from typed error codes rather
  than HTTP status or message text. When certainty matters, project definite
  rejection versus unknown remote outcome for the workflow; do not retry an
  uncertain mutation as though it were definitely rejected.
  The classes and their channels are the `failure-classification` skill.
- For latest-input calculations, let the consuming workflow cancel obsolete
  work before dispatching the next prepared input. Use rejecting admission at
  the Resource when overlap is invalid; avoid obsolete queues and Resource-owned
  debounce state.

## Live data

- Model request-changing dependency facts as args, not refresh-only reactions.
- Accept synchronous initial emission only as part of subscription registration.
- Skip unchanged direct writes and define precedence for competing committers.
- A Service owns connection setup, raw events, reconnect, and teardown. A Resource
  owns domain snapshot folding, gap recovery, and accepted selection.
- Derive subscription selection from accepted observable results, not form drafts
  or pending args. Failure or cancellation keeps the prior selector and lane
  while that incarnation remains valid.
- Bind granular demand to the actual initialized field consumers observe.
  Bind hydrated replacement models before commit and guard reporting after runtime
  closure. Do not add result aliases, standalone computed boxes, or mounted flags
  solely to intercept demand.
- Let Frond apply changed scopes through `Live.update` or its stop/start fallback.
  `updateArgs` alone does not change demand. If the real observed field cannot
  carry the selector, revise identity or report an upstream gap instead of
  adding a second subscription reconciler.

## Hydration context

- Match converters to actual transport output. A revived decimal or date uses
  raw mapping; a decimal string uses the repo's shared converter and decimal
  library. Do not recreate transformer behavior in local converters.
- For serializr trees needing runtime presentation, prefer `withContext` and
  `deserializeWithContext` from the repo's shared serialization package. Follow
  an explicit instruction from the user to use
  another helper; override only this helper preference and retain the same
  narrow live-capability contract.
- Keep a readonly context type beside the model family. Pass live capabilities,
  not a runtime instance, copied locale, or translated strings. Injection alone
  does not make a capability observable.
- Apply `@withContext` to context-dependent classes with an owned serializr schema
  after field decorators establish it. Preserve serializr-compatible legacy
  decorators. Store context in an undecorated private field so it is not response
  data or JSON output.
- Check context with `satisfies ModelFamilyContext` at hydration even when only
  nested models consume it; nested constructor requirements are not inferred.
  Native `object()` and `list(object())` share the envelope. A converter starting
  a separate tree forwards context explicitly; context is scoped per hydration.
- Hydration is synchronous. Finish asynchronous serializr reference lookups
  before commit; the helper does not await them or define update identity policy.
  Attach required catalog capabilities to every replacement tree before commit.

## Computed presentation

- Keep raw fields for calculations, requests, persistence, and comparisons.
  Format display through computed getters; do not calculate from formatted
  strings or add getters returning raw fields unchanged.
- Put domain grouping, ordering, date bucketing, status, and actionability on
  models. UI owns layout and ordering based on collection structure, immutable
  identity, or local interaction rather than recreating domain policy.
- Preserve backend closed states instead of compatibility booleans. Adapt a
  state to a widget boolean at the widget boundary.
- Use computed getters for zero-argument observable derivations in the model's
  annotation/decorator mode. Use `computedFn` for parameterized derivations with
  consistent runtime arity; omitted trailing arguments violate its DeepMap contract.
  Keep varying-arity methods plain with an explicit observation/memoization reason
  until their input contract is closed; avoid padding wrappers and manual caches.
- Localized getters read live observable formatting capabilities so locale
  changes need neither model replacement nor refetch. Keep precision, sign,
  notation, locale, and time zone in the application's formatting policy.
- Lists observe membership; row observers dereference displayed getters. Avoid
  collection-wide DTO mappings that subscribe the list to every display field.
  Static UI text and render-local clocks stay with their presentation owner.

## Persistence

A storage Service owns the external string capability and platform failures.
The domain Resource owns keys, schema, version, migration, corruption/default
policy, deletion, and committed state. Persist or delete before result commit;
write failure retains the exact prior committed value. Persistence contracts
do not import generated backend types through a sibling Resource.

## References

- For worked typed acquisition, Resource identity, accepted-query replacement, and authoritative mutation commits, read [references/examples.md](references/examples.md).
- For retention boundaries, validity and commit metadata, staging, mutation certainty, reconciliation, and persistence policy, read [references/consistency.md](references/consistency.md).
- For serializr field mechanics, nested live context, computed presentation, and observer boundaries, read [references/presentation.md](references/presentation.md).
- For accepted Live selection, granular demand, snapshot and tick commits, gap recovery, and stream failure, read [references/live-resources.md](references/live-resources.md).
