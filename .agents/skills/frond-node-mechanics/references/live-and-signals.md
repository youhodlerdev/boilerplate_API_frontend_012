# Live and signals

## Contents

- Live descriptor
- Demand and leases
- Live-store exception
- Typed signal channels
- Retention
- Subscriber failures

## Live descriptor

Use `Frond.Driver.Live({start, update, stop})` for continuous work such as
subscriptions, sockets, and tick sources, because the runtime starts and stops
it from observed demand rather than from a single operation.

| Member | Signature | Responsibility |
| --- | --- | --- |
| `start` | `(ctx, demand) => resource` | Acquire the resource for the current demand and return it |
| `update` (optional) | `(ctx, resource, demand) => void` | Adjust the running resource to changed demand |
| `stop` | `(ctx, resource) => void` | Dispose exactly the resource `start` returned |

The Live context carries `node` and `signal`; the stop context adds `reason`.
It has no staging helpers and no `deps` member. Reach dependencies through the
node and change the result through the paths below.

The `signal` belongs to the current transition: it aborts when that start or
update is interrupted, not when the resource later stops. Do not use it as the
resource's lifetime.

Stop reasons are `DemandInactive`, `DemandChanged`, `UpdateFailed`,
`NodeReleased`, `NodeEvicted`, `GraphStopped`, `ReadyInvalidated`, and
`StartInterrupted`.

- Without `update`, changed demand stops the resource with `DemandChanged` and
  starts a new one.
- A failed `update` stops the resource with `UpdateFailed` and makes one bounded
  restart for the latest demand; it does not retry in a loop.
- A resource that `start` produced after its delivery was interrupted still
  reaches `stop`.

## Demand and leases

Read `node.result` directly for ordinary observable demand, because `result`
is an `observable.ref` that reports `{field: 'result'}` demand when read. Do
not add proxy fields or computed aliases to intercept that observation.

Report granular demand from the field consumers actually observe through the
protected `reportResultObserved(scope, observed)`. Changed scopes reach
`update`, or the stop and start fallback; args changes alone do not establish
demand. "Demand binding" in the `frond-resource-models` skill's live-resources
reference owns the binding sequence.

Acquire a manual lease only for demand outside observable consumption, such as
a headless or background consumer:

```ts
const lease = await ordersHandle.acquireLiveLease('manual', scope);

switch (lease._tag) {
  case 'Held':
    // Keep this exact lease and dispose it when the consumer ends.
    return lease.lease;
  case 'Failure':
  case 'NodeMissing':
    // No demand was recorded; report or retry under the consumer's policy.
    return undefined;
}
```

Call `dispose()` on the exact `Held` lease. Removing one demand source does not
stop Live while another source keeps demand active.

Best-effort analytics publication is a separate exception owned by the
`application-observability` skill; it does not use Live demand.

## Live-store exception

A Node or Service may write a stable observable store on its result directly,
instead of dispatching one action per event, when a high-frequency source
drives it. Every action takes a turn in the serialized lane, emits runtime
events, and commits; a feed that fires every second should not pay that.

The exception covers a store written by a `Driver.Live` listener or by an
incarnation-scoped listener that is not Live, such as an SDK event callback,
a connectivity listener, or another Service publishing a status flag through a
bound setter on that result. This is the one case where another owner writes a
result without an action; the write is state only, per the list below. Frond
has no bound-setter or fence primitive; both are the owner's code.

Apply "Tick application" in the `frond-resource-models` skill's live-resources
reference to every direct write. It owns reading the current result at event
time, skipping unchanged values, one MobX action per event, decoding before
mutation, and precedence against action and refresh commits. The owner
qualifies only when these also hold:

- The written fields live in a stable, node-owned observable store or
  observable model on the result, never in a plain envelope field, because a
  plain field written in place is invisible to observers.
- Writes run inside the stop fence: after the listener is bound in `start` or
  acquire and before `stop` or the `ctx.nodeSignal` abort unbinds it. Frond
  does not drop a late callback for you; the listener checks the fence itself.
- A dependent's synchronous callback that runs inside that fence may write
  too.
- Nothing throws out of the listener. Drop or report invalid input there,
  because no action owns that failure.
- Every reader of the fields follows the `observer` rule in the
  `frond-app-composition` skill's "React boundary".
- Side-effectful commands such as network, SDK, storage, or analytics delivery
  stay actions. The exception covers state writes, not work.
- Every direct write carries a comment at its write site naming this rule, so
  a reviewer can find each exception.

**Do**

```ts
acquire: Frond.Driver.Acquire(ctx => {
  // No refresh or action replaces this store during the incarnation.
  const store = new ConnectivityStore();
  const unsubscribe = ctx.deps.platform.result.onConnectivityChange(online => {
    // Live-store exception: direct write from an incarnation-scoped listener.
    if (ctx.nodeSignal.aborted || store.online === online) {
      return;
    }
    runInAction(() => {
      store.online = online;
    });
  });
  ctx.disposers.add(unsubscribe);
  return {store};
}),
```

A store created in acquire that no refresh or action replaces may be captured
by the listener, as above. Any other write reads the current result at event
time.

**Do not**

```ts
ctx.deps.platform.result.onConnectivityChange(online => {
  // Unfenced, unmarked, and a plain field written in place.
  result.online = online;
});
```

## Typed signal channels

Define each channel once with `Frond.Signals.defineChannel<Events>({name,
policy})` and export the definition, because two definitions sharing a name are
one channel to the runtime whatever their event maps say.

- The event map is types only; payloads are not validated at runtime. Keep
  that for trusted in-process events and decode payloads that arrive from a wire.
- Build records with the definition's `signal(name, payload)` and publish them
  through `ctx.signals`. The untyped `Frond.Signals.signal` skips the event map.
- Subscribe through the definition's `subscriber({name, handle})`, which limits
  delivery to that channel and narrows records by name.
- Register the definition through the runtime's `channels` option.
- Keep durable state in results. A signal announces that something happened; it
  is not a graph dependency.

## Retention

Choose retention per channel, because retention is a window, not a delivery
guarantee.

- `{retention: 'none'}` keeps nothing.
- `{retention: 'bounded', bufferSize}` keeps the most recent records.
- A channel published without a registered policy keeps a bounded window of
  128 records.

Order retained records by `sequence`, not by `recordedAt`. An empty retained
buffer does not prove that nothing was published.

## Subscriber failures

A subscriber failure is the subscriber's. The runtime records it as its own
runtime event and the publishing driver continues, so do not report it as a
failure of the publishing operation.

Subscribers run one at a time for each published record. Retained records share
one `sequence` order across channels; do not infer ordering beyond it.
