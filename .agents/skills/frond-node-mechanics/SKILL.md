---
name: frond-node-mechanics
description: Applies the Frond Node descriptor and driver contract. Applies to authoring or reviewing carrier mode, args and keys, driver overrides, result staging, hidden internals, operation and incarnation signals, action admission, ready-node versus handle action results, cancellation, the Live descriptor lifecycle, typed signal channels, disposers, and teardown.
metadata:
  ui-vault-group: frond
---

# Frond node mechanics

## Authority and scope

This skill owns how a Node uses the Frond descriptor and driver contract. The
`frond-app-composition` skill owns where a Node belongs, the
`frond-resource-models` skill owns Resource commit and live-data policy, and the
`frond-form-workflows` skill owns workflow outcomes.

Verify every API against the installed `@frondruntime/*` types and source before
relying on it, because examples can describe a different release. A rule
labelled "Frond 0.5:" or "Frond 0.6:" differs between those releases; an
unlabelled rule holds for both.

## Carrier and descriptor

- Declare `readonly mode: 'async'` or `readonly mode: 'effect'` once, as the
  first member of the `Frond.NodeSpec` carrier. Extend `Frond.NodeBase` directly
  and build the descriptor with the matching `.async` or `.effect` factory,
  which rejects a mode mismatch.
- Wrap hooks in `Frond.Driver.Acquire`, `Refresh`, `Release`, `Live`, and
  `Action`. Every descriptor needs an acquire hook. Let the factory infer
  context and action-input types rather than annotating them by hand.
- Choose `resourceSpec`, `serviceSpec`, `facadeSpec`, or `nodeSpec` for
  readability. Kind is diagnostic metadata; it changes no readiness,
  serialization, or cleanup behavior.
- Read args and dependencies in acquire. The acquire context has no `node`,
  because the ready node does not exist yet; refresh and action contexts add
  `node` and `refreshDep`.

## Args and keys

- Use `Frond.Args.none`, `Frond.Key.singleton()`, and `Frond.Key.structure(...)`.
- Keep args and key inputs JSON-shaped, because canonicalization rejects
  functions, `Date` values, class instances, and non-finite numbers.
- Canonicalization sorts object keys and caps a canonical key at 2048
  characters. It does not normalize domain values; trim, case-fold, or rescale
  at the owning ingress before building args.

## Drivers and overrides

- Write hooks inline in the descriptor by default. Use `.fromDriver` or
  `Frond.specWithDriver` only for a platform split, production injection, or a
  genuinely shared driver. Type a standalone driver as
  `Frond.NodeDescriptor<Spec, 'async'>['driver']`.
- `specWithDriver` keeps the original tag, key, kind, dependency resolver, and
  prototype; a driver of the other mode throws `FrondNodeSpecError`. Install it
  through `createRuntime({specOverrides: [{from, to}]})`.
- A production override keeps the dependency topology. `mockSpec` keeps the
  original dependencies unless its overrides pass a replacement `dependencies`
  resolver, and `readySpec` supplies an empty one. The `frond-runtime-testing`
  skill owns test seam choice.
- Cross modes with `Frond.unwrapEffect` and `Frond.wrapPromise`, never with a
  second call channel. `unwrapEffect` rejects a typed failure with the original
  error and a defect or interruption with its Cause. `wrapPromise` passes an
  `AbortSignal` to the thunk; the underlying work stops only if it consumes it.
- Choose between async and Effect mode by the capability's lifetime needs, as
  "Async and Effect mode" in the `frond-app-composition` skill's
  environment-and-hosts reference describes.

## Result staging

- Stage result changes through `ctx.setResult`, `ctx.patchResult`, and
  `ctx.setResultValidity`. Staged writes commit only when the hook succeeds, so
  a failed or cancelled hook leaves the committed result unchanged.
- In async mode the staging helpers return `void`. In Effect mode they return
  `Effect<void>` and `ctx.tryPromise` is available; yield or compose those
  Effects, because a discarded Effect stages nothing.
- A defined acquire return supersedes the staged result but keeps explicitly
  staged validity. Refresh returns nothing and commits through staging.
- An action's return value is caller output and never replaces the result.
  "Replacement staging" in the `frond-resource-models` skill's consistency
  reference owns how a replacement is prepared and staged.
- Return `Frond.resultCommit` when a value and its validity or load time must
  commit together; the `frond-resource-models` skill owns that policy in its
  consistency reference.

## Hidden internals

- Keep driver-only machinery off the public result with
  `Frond.withInternal(publicResult, internals)` and read it in the driver with
  `Frond.internalOf(result)`.
- The internal slot is non-enumerable, so an object spread drops it and
  `internalOf` then throws. Build a replacement with
  `Frond.carryInternal(previous, next)`.
- `patchResult` clones enumerable plain data by value and carries the internal
  slot by reference, so internals are neither copied nor rolled back by a
  failed patch. Arrays, including array subclasses and observable arrays, take
  the array branch first and are cloned element by element. MobX observable
  objects, class instances and other non-plain values fail the clone unless
  `resultPatch.nonPlainClone` is `'share'` or a clone function; choose it under
  "Identity-preserving patches" in the `frond-resource-models` skill's
  consistency reference.

## Operation and incarnation signals

- Pass `ctx.signal` to everything the current acquire, refresh, or action
  awaits. It belongs to that operation; never retain it in a long-lived callback.
- Bind long-lived listeners to `ctx.nodeSignal`. Each ready-node incarnation
  has one, created before acquire; it aborts once on release, eviction, ready
  invalidation, runtime stop, or an acquire that settles without committing.
- Combine an additional caller signal with `AbortSignal.any` rather than
  hand-wired abort listeners.

## Actions

- Queue admission is the default; declare `admission: 'reject'` or
  `admission: 'join'` in the action options. "Action ownership and admission"
  in the `frond-resource-models` skill's consistency reference owns which to
  choose.
- Every action runs in the Node's single serialized lane with refresh and args
  updates. Admission decides which calls enter that lane, not concurrency.
- A ready-node action rejects on failure; a handle action returns an
  `ActionResult`. Pick the channel by who owns the rejection.
- Cancel a caller's action through `handle.action(name, input, {signal})` or by
  interrupting the calling Effect fiber; typed `actions.*` facades take input only.
  A join call keeps running after its last caller cancels.

For admission keys, deadlines, the lane, failure channels, and cancellation
outcomes, read [references/actions.md](references/actions.md).

## Live and signals

- Use `Frond.Driver.Live` for continuous work driven by observed demand, never
  for one-shot fetches. `start` returns the resource, `stop` disposes it.
- Read `node.result` directly for ordinary demand; report granular demand
  through `reportResultObserved` from the observed model field.
- Publish typed runtime signals through `ctx.signals` on a registered channel.
  A subscriber failure is the subscriber's; it never fails the publisher.

For Live descriptors, leases, demand changes, the Live-store exception, and
typed channels, read [references/live-and-signals.md](references/live-and-signals.md).

## Cleanup and teardown

- Register incarnation cleanup with `ctx.disposers.add(fn)`. Disposers run at
  most once, in reverse registration order, one at a time, each bounded by the
  runtime `driverTimeouts.release` deadline. A failing or timed-out disposer is
  recorded as `DisposerFailed`, with a `DisposerTimedOut` cause on timeout, and
  the rest still run. A disposer added after the bag settles runs detached.
- Do not wrap `ctx.disposers` entries in flags or memoized guards; the runtime
  already supplies once-only, ordered, bounded execution. An application
  object's own `dispose()` follows "Explicit disposal" in the
  `frond-app-composition` skill's runtime-lifecycle reference.
- `onRuntimeClose(fn)` on a `NodeBase` subclass registers a ready-node
  disposer. It runs when that node closes through release, eviction, or runtime
  stop, not only when the runtime stops.
- One node closes in this order: `nodeSignal` aborts, Live stops, the release
  hook runs, disposers drain, and the node closes. After close, node getters
  throw `FrondNodeClosed`.
- Capture the handles release needs before its first await. Release and
  disposers that exceed their deadline keep running after close, where a
  reread of the node throws.
- Frond 0.5: runtime stop releases nodes without dependency ordering, so a
  dependency can close before its dependent's release runs.
- Frond 0.6: runtime stop tears down dependents before their dependencies.

## Review trace

Trace one incarnation from acquire through each operation it admits, every
listener it binds, and the teardown that ends it. Name the signal, lane, and
disposer each piece of work depends on.

## References

- For admission keys, deadlines, the serialized lane, failure channels, and caller cancellation, read [references/actions.md](references/actions.md).
- For Live descriptors, leases, demand changes, the Live-store exception, and typed signal channels, read [references/live-and-signals.md](references/live-and-signals.md).
