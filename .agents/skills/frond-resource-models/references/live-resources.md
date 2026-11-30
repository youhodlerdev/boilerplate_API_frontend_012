# Live Resources

## Contents

- Connection and domain ownership
- Baseline and accepted selection
- Demand binding
- Snapshot and tick commits
- Tick application
- Gap recovery
- Failure and lifetime
- Live evidence

## Connection and domain ownership

Keep connection setup, raw events, reconnect, resubscription, authentication binding, and teardown in the transport Service, because a Resource owns domain meaning rather than a second connection lifecycle.

The Resource owns baseline acquisition, domain snapshot folding, accepted selection, and gap recovery. A Surface reads the same Resource result whether updates arrive through refresh or Live.

Expose typed subscription delivery and a disposal contract through the capability. Keep protocol machinery and transport implementation details inside the Service.

Use the installed Frond Live API. Do not infer a binding or lifecycle signature from these examples; installed source owns those mechanics. The `frond-node-mechanics` skill owns how a Node uses the descriptor and driver contract.

## Baseline and accepted selection

Acquire the baseline through the declared transport dependency and hydrate it before readiness. Live updates continue the same canonical fact rather than creating a separate stream cache.

Derive subscription selection from the accepted observable result, because drafts and pending args can describe a query whose replacement never commits.

**Do**

```ts
// Read when preparing the accepted result's demand scope.
const selector = orders.result.acceptedQuery;
```

**Do not**

```ts
// Neither value establishes which query produced the visible rows.
const selector = form.values.filters;
const pendingSelector = orders.args.filters;
```

For explicit Apply, the form owns draft filters. The Resource owns accepted filters and rows. Pending, failed, or cancelled replacement preserves the previous selector and lane while that incarnation remains valid.

A singleton still owns one current query. Independently retained selections require distinct stable identities rather than competing Live scopes on one singleton.

Model dependency facts that affect a request as args, adding them to the key
only when they define identity. Do not use a Live `reaction` or `autorun` whose
only effect is same-node refresh, reload, or synchronization.

Accept a synchronous initial Live emission only when the subscription API
defines it as part of registration. Do not synthesize activation freshness with
a separate probe, request, or `fireImmediately` reaction.

## Demand binding

Bind granular demand to the actual initialized field consumers observe, because observing a proxy field creates a second demand authority.

Use this sequence:

1. Initialize the model field as a MobX atom before binding.
2. Bind the acquired model through the installed mechanism.
3. Hydrate and bind each replacement model before `ctx.setResult`.
4. Report the accepted selector associated with that model.
5. Let Frond apply changed scopes through `Live.update` or its stop/start fallback.
6. Guard reporting after runtime closure.

For a serializr-hydrated observable collection, initialize the field in its declaration.

**Do**

```ts
@observable
@serializable(list(object(OrderItem)))
items: OrderItem[] = [];
```

**Do not**

```ts
@observable
@serializable(list(object(OrderItem)))
items!: OrderItem[];
```

The second form does not establish the field before hydration under a decorator mode that creates atoms through initialization.

Result observation supplies ordinary demand. Component presence alone does not. React adds no mount flag, subscription effect, or local reconciler.

Use manual demand only for headless or background consumers that observe nothing. `updateArgs` changes request args; it does not itself change demand or establish an accepted selector.

If the actual observed field cannot carry the required scope, revise identity or report an upstream gap. Do not add a result alias or standalone computed box solely to intercept observation.

## Snapshot and tick commits

Choose commit policy from payload meaning and the installed runtime contract, because complete snapshots and incremental ticks have different identity requirements.

| Update | Policy |
| --- | --- |
| Initial acquisition | Return the complete hydrated baseline |
| Refresh or gap resynchronization | Prepare a complete replacement and stage `ctx.setResult` |
| Complete authoritative live snapshot | Hydrate it, then dispatch the declared action that stages it as the complete result; at tick frequency, replace the stable store's contents under "Tick application" and the `frond-node-mechanics` skill's Live-store exception |
| High-frequency incremental tick | Use a synchronous node-owned method over the current result when installed Frond supports that contract |
| Validity or stream-level transition | Use a declared staged action |

For `BalancesResource` whose live payload is a complete balance snapshot, retain complete replacement semantics. Do not reinterpret missing entries as unchanged incremental state.

Keep high-frequency incremental ticks out of the serialized user-action lane when the runtime provides a sanctioned tick path, because per-tick actions compete with user operations and advance Frond revisions.

A Live context does not imply access to action-driver staging helpers. Do not add `setResult`, `patchResult`, or dependency fields to that context by assumption.

## Tick application

Look up tick targets through `untrackedResult()` at application time, because refresh may have replaced the model graph since the preceding event.

The following method belongs on a Resource whose installed Frond contract permits observable-result tick mutation. The payload is already decoded before entry, with amounts in the repo's decimal type.

**Do**

```ts
applyBalanceTick(update: Readonly<{
  id: string;
  available: Decimal;
}>): void {
  const balances = this.untrackedResult();

  // Live-store exception: direct write from a Live tick.
  runInAction(() => {
    const balance = balances.find(item => item.id === update.id);

    if (balance && !balance.available.eq(update.available)) {
      balance.available = update.available;
    }
  });
}
```

**Do not**

```ts
// Captured when the subscription starts.
const balance = node.untrackedResult().find(item => item.id === selectedId);

function onTick(available: Decimal): void {
  runInAction(() => {
    if (balance) {
      balance.available = available;
    }
  });
}
```

The Live listener that calls this method checks the stop fence before calling it, as the Live-store exception requires.

The pair assumes the declared domain policy ignores updates for absent rows. If an absent target indicates a gap, recover through the staged action lane instead.

Skip unchanged values using the model's domain equality before writing. Give
direct Live writes exclusive ownership of their fields, or document precedence
against action and refresh commits at the write site. A direct write does not
queue behind an in-flight operation; its later commit can overwrite that tick.

Keep tick application synchronous and atomic in one MobX action. Perform decoding before mutation. Do not use the tick lane for external work, hydration, validity changes, or resynchronization.

Drop a malformed payload with one diagnostic when that is the stream's declared decoding policy. Do not partially mutate models before deciding whether the payload is valid.

For the conditions every direct write to a stable result store must meet, whether from a Live tick or another incarnation-scoped listener, follow "Live-store exception" in the `frond-node-mechanics` skill's live-and-signals reference.

## Gap recovery

Resnapshot when delivery resumes after a possible gap, because continuing incremental updates does not recover missed state.

Run a declared resync action through the same transport dependency. Prepare, hydrate, and stage the complete replacement using the ordinary Resource commit policy.

Use joining admission when concurrent gap notifications request the same resynchronization. A gap for a different accepted selector is not automatically equivalent work.

Keep the accepted selector and prior valid snapshot until resync succeeds. A failed resync follows refresh-failure behavior; it does not fabricate an empty result.

Do not add a generic invalidation Service or signal-driven state channel to avoid naming the canonical Resource requiring recovery.

## Failure and lifetime

Separate stream failure from result failure, because a dropped subscription does not itself invalidate a previously committed snapshot.

Retain the last ready snapshot after stream failure or completion while the incarnation remains valid. If domain policy changes validity, execute that change through the installed staged mechanism rather than adding a `stale` result variant.

For an unrecoverable stream failure, request resynchronization under the Resource's declared policy. If acquisition also fails, retain the prior result only to the extent allowed by its validity contract.

Dispose the subscription before propagation can continue when Live stops. Cancellation is lifetime termination rather than an application failure.

Use the installed cancellation and disposal contract to reject late events and reporting after closure. Do not introduce mounted flags, retained model references, or a second connection owner.

Live delivery is a data path, not an automatic freshness policy. Define aging or expiration only when the domain requires it.

## Live evidence

Use the Frond harness with a controlled typed subscription capability and the real Resource.

Verify the Resource's added policy:

- A payload applies the declared complete-snapshot or incremental identity policy.
- A tick targets the current model graph after refresh replacement.
- A possible gap starts the declared resync and commits one complete replacement.
- Concurrent equivalent gaps follow the chosen admission policy.
- Stream failure retains the last valid snapshot.
- Malformed payload handling produces the declared diagnostic without partial mutation.
- A replacement changes accepted selector and lane together.
- Failed or cancelled replacement retains the prior selector and lane.
- Resource-owned callbacks do not commit or report after closure.

For granular demand, use MobX `autorun` over the actual field consumers observe and verify selector rebinding without React.

Do not repeat Frond's generic observation, lease, stop-reason, or eviction tests unless the Resource adds distinct policy. When stream failure and completion share one policy, one focused terminal-policy proof is sufficient.

See the `frond-runtime-testing` skill for harness composition.
