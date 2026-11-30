# Actions

## Contents

- Admission
- Deadlines
- Serialized lane
- Action failure channels
- Caller cancellation
- Action evidence

## Admission

Declare admission in the action options, because the policy decides what
happens to a call that arrives while another is in flight.

| Policy | Declaration | Overlapping call |
| --- | --- | --- |
| Queue (default) | No `admission` option | Waits for earlier calls and then runs |
| Reject | `admission: 'reject'` | Fails without running |
| Join | `admission: 'join'` | Shares the in-flight run with the same admission key |

A void-input join shares one run per node and action; it takes no
`admissionKey`, and the option type rejects one. A join with input requires
`admissionKey: input => key`, because only the key decides which calls are
equivalent work.

```ts
actions: {
  refreshQuote: Frond.Driver.Action(
    async (ctx, request: QuoteRequest) => {
      // ...
    },
    {admission: 'join', admissionKey: request => request.pair},
  ),
},
```

"Action ownership and admission" in the `frond-resource-models` skill's
consistency reference owns which admission an operation should choose; this
reference owns how to declare it.

## Deadlines

Set `timeout` on an action only when its contract differs from the runtime
default, because an omitted timeout inherits `driverTimeouts.action`, 15000 ms
unless the runtime overrides it.

- A number is a positive finite deadline in milliseconds; a literal `0` fails
  to type-check and other invalid numbers fail at runtime.
- `'unbounded'` removes only the deadline. Runtime stop, eviction, and caller
  interruption still end the action.

## Serialized lane

Treat each Node as one serialized lane, because actions, refreshes, and args
updates all submit to the same cell and run one at a time.

Admission decides whether a call is submitted; it never lets two operations run
on one Node at once. Work that must proceed in parallel with an operation
belongs on another owner, not in a second admission policy.

## Action failure channels

Pick the action channel by who owns a failure, because the two channels report
the same failure differently.

| Channel | Success | Failure |
| --- | --- | --- |
| Ready-node `node.actions.*` (async mode) | Resolves with the output | Rejects with the failure |
| Ready-node `node.actions.*` (Effect mode) | Succeeds with the output | Fails the Effect |
| Handle `handle.actions.*` and `handle.action(...)` | `ActionResult` with `_tag: 'Success'` and `value` | `ActionResult` with `_tag: 'Failure'` and `error` |

A ready-node action on a closed node rejects with `FrondNodeClosed`. A handle
`Failure` arm is a returned value, not a thrown error; do not wrap it in
`try`/`catch` or treat it as an exception.

For async-driver nodes, ready-node actions reject operation failures;
public-handle actions return typed `ActionResult` values. For inline
`operationFailure` recovery, preserve the public-handle path or the existing
dispatcher that settles already-presented failures. Do not replace that path
with `void readyNode.actions.*` without an explicit rejection owner, because
the rejection then escapes unhandled while the failure is already presented.
Verify failure and retry behavior after any change of channel.

**Do**

```ts
const outcome = await ordersHandle.actions.cancelOrder({orderId});

if (outcome._tag === 'Failure') {
  // operationFailure presents this failure inline; nothing else reports it.
  return;
}
```

**Do not**

```ts
// The rejection has no owner while operationFailure already presents it.
void ordersNode.actions.cancelOrder({orderId});
```

The `frond-form-workflows` skill owns which failure classes reach
`operationFailure` and which become typed outcomes; the
`failure-classification` skill owns the classes themselves.

## Caller cancellation

Pass caller cancellation through the one channel that accepts metadata,
because the typed `actions.*` facades take input and nothing else.

- Call `handle.action(name, input, {signal})` and run the returned Effect, or
  interrupt the calling Effect fiber.
- A signal that is already aborted settles the call as interrupted without
  submitting it.
- Queue and reject calls are interruptible. A cancelled call still waiting in
  the lane settles without running; an active one aborts its `ctx.signal`, and
  the driver stops only where its awaited work consumes that signal.
- A join call is shared and not interruptible. Cancelling a caller settles only
  that caller, and the run continues even when its sole or last caller cancels,
  including while it is still queued.

Cancellation ends the local operation. It does not prove that a remote mutation
already sent was rejected; the `frond-resource-models` skill owns that outcome.

## Action evidence

Hold the driver with a deferred gate to prove admission, overlap, cancellation,
and ordering, as the `frond-runtime-testing` skill describes. Test the policy a
Node declares, not Frond's generic scheduler.
