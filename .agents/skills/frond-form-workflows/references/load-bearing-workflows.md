# Load-bearing workflows

## Contents

- Load-bearing boundary
- Admission and immutable input
- Cancellation and acceptance
- Failure channels
- Truthful result and operation order
- Staged result and host handoff
- Retry identity and private attempt state
- Submission locks and late settlement
- Latest-input work
- Contract evidence

## Load-bearing boundary

Give correctness-sensitive async work to a graph action, because overlap, cancellation, retry, remote acceptance, or handoff can change the domain outcome.

Form submission, order confirmation, external account connection, and sign-out can have this contract. Synchronous edits, focus, blur, touched state, validation paint, and local draft reset stay with the form.

A form prepares input and exposes the renderer-facing command. Its workflow Node owns execution through declared dependencies. Keep the repo's form engine, schema library, decimal library, and test runner; none of those choices changes the ownership boundary.

## Admission and immutable input

Use the Frond action lane and choose its installed `queue`, `reject`, or `join` policy deliberately, because a second queue or promise cache duplicates admission.

Reject overlapping writes when they could violate the mutation contract. Use cross-action exclusion only when different actions share an explicit Node-owned invariant; an action lane does not by itself specify that domain policy.

For latest-input work, cancel superseded operations before dispatching the next
snapshot. Do not queue obsolete fee previews, add a local pending flag around
the lane, or place debounce state in a Resource.

Capture complete immutable input before admission. A form prepares and validates it; another caller snapshots its own intent. After admission, validate graph-owned invariants against that snapshot and declared dependencies rather than rereading editable state.

A readonly type does not justify retaining a mutable field or renderer object. Later edits cannot change the command already admitted.

## Cancellation and acceptance

Pass `ctx.signal` to awaited work, because Frond owns interruption and staged-result cancellation.

**Do**

```ts
submit: Frond.Driver.Action(async (ctx, submission: ProfileSubmission) =>
  ctx.deps.transport.result.client.profile.mutate(
    submission,
    {signal: ctx.signal}
  )
),
```

The transport method is a domain contract. The fragment demonstrates signal propagation, not a complete mutation-recovery policy.

**Do not**

```ts
submit: Frond.Driver.Action(async (ctx, submission: ProfileSubmission) => {
  const outcome = await ctx.deps.transport.result.client.profile.mutate(
    submission,
    {signal: ctx.signal}
  );
  ctx.signal.throwIfAborted();
  return outcome;
}),
```

Do not add a post-await abort check after a dependency already accepted the
operation signal. A form-side supersession check instead compares the returned
private outcome with the form's current prepared input before editing the form;
later draft edits can obsolete an outcome without aborting its operation. Keep
action cancellation with Frond and request deadlines with the declared I/O
capability. Do not add another scheduler or cancellation lifecycle.

Separate operation cancellation from remote acceptance. Frond can interrupt local work and discard staged result changes; that does not prove an outbound mutation was rejected remotely.

- Cancellation before mutation dispatch leaves no uncertain remote outcome for that mutation.
- After dispatch without a definitive response, preserve the unknown-outcome disposition and follow the owning recovery contract. Retain input and request identity when that contract requires them.
- After confirmed acceptance, cancellation cannot make repeating the mutation safe.

Cancellation itself is not a business rejection.

A signal accepted by the dependency does not establish backend idempotency or undo a remotely accepted mutation.

## Failure channels

Use the `failure-classification` skill as the authority for classes, channels,
retry, and reporting. Apply these Frond bindings without reclassifying an ending
or overriding that skill's sent-mutation rule.

| Class or local preparation issue | Frond binding |
| --- | --- |
| Preparation or validation issue | Form-owned validation state; no action dispatch |
| Refusal | Typed action outcome, matched by declared tag |
| Invalid input | Form-owned field state from typed validation issues |
| Session | Session owner; no caller-owned correction or retry policy |
| Transport | Frond `operationFailure`; retry only under the canonical class rules |
| Outcome unknown | Closed graph-owned workflow disposition; reconcile before resend |
| Defect | Frond `operationFailure`, reported once through the runtime sink; error boundary for failed reads; no expected feedback |
| Cancellation | Frond cancellation |

Classify once at the boundary. Derive refusal copy from its declared tag, never
from text the error carries.

Report defects once through the runtime sink; do not report expected classes as
exceptions or add a second domain-rejection channel. Do not turn every rejected
action promise into expected feedback or catch-and-ignore unexpected defects.

A generic operation-failure channel is not a domain error code. It can contain cancellation and unexpected runtime failures, so a Surface does not infer rejection copy or retry eligibility from it.

Classify typed backend outcomes only after transport restores their generated
shape. Treat a deserialization defect as a defect, not backend rejection. For a
sent mutation without a definite decoded reply, retain outcome unknown for
recovery and report the defect once as `failure-classification` requires. Keep
raw-response recovery out of the workflow classifier.

## Truthful result and operation order

Stage only the domain meaning the completed work supports, because a terminal result cannot claim synchronization or handoff guarantees that have not happened.

Execute required steps in this order:

1. Admit the immutable input.
2. Validate graph-owned invariants.
3. Perform external work.
4. Classify the remote outcome and record acceptance knowledge.
5. Complete correctness-critical Resource reconciliation.
6. Stage the truthful accepted result.
7. Publish advisory accepted-outcome analytics when declared.
8. Perform required host handoffs last.
9. Return and let Frond commit.

Remote acceptance is the point of no return; renderer observation of the result is later. Reconciliation, analytics, notification, and navigation are present only when the contract requires them.

Use an authoritative mutation response when it already supplies the next state. A later refresh failure preserves the prior readable snapshot when promised and leaves the accepted mutation outcome intact. Distinguish an accepted mutation awaiting required reconciliation from a mutation that has not happened.

Advisory analytics announces the accepted domain outcome, not React observation of a staged result. Keep its delivery with the declared analytics capability; advisory delivery does not become another required mutation step.

Perform navigation and notification after other fallible required domain work. Do not run another mutation, validation, or required synchronization after a host handoff.

A host failure after acceptance follows the declared accepted-outcome policy: retain acceptance and present or report the handoff failure. Do not expose the original mutation as retryable because its host handoff failed. Preserve runtime reporting for unexpected defects.

## Staged result and host handoff

Distinguish staging from external visibility, because Frond commits staged result writes only when the action succeeds.

Calling `ctx.setResult(...)` before navigation does not mean React can observe that result before navigation executes. The action still has work to complete before commit.

When result-visible-before-handoff is an explicit requirement, use a follow-up action or a post-commit mechanism supplied by installed Frond. Do not invent that mechanism or reconstruct refresh, navigation, notification, retry, or analytics sequencing in a React effect.

React initiates domain intent and renders observable state. The workflow owns the dependency sequence.

Keep frozen input, request identity, and acceptance knowledge in Node-private incarnation state when they need to survive staged-result rollback. A failure after acceptance may roll back a staged result without erasing the fact that the remote mutation succeeded.

## Retry identity and private attempt state

Make retry opt-in and retain the original normalized input and request identity, because a retry with edited input is a new attempt.

For a potentially repeatable mutation, retain acceptance knowledge with that input and identity until an explicit permitted transition abandons or replaces them. The staged graph result carries only the presented disposition.

| Known state | Permitted recovery |
| --- | --- |
| Definite validation rejection | Discard frozen intent; correction may create a new attempt |
| Mutation pending | Retain input and identity while the outcome is unresolved |
| Mutation accepted | Reconcile projections or retry a declared handoff; do not repeat the mutation |
| Outcome unknown with an idempotency contract | Reuse the exact input and identity under that contract |
| Definite technical failure | Follow the declared policy for whether a fresh attempt can duplicate work |

A transport timeout or lost response does not establish definite rejection. Without backend idempotency, repeating a request cannot provide a duplicate-prevention guarantee across requests; state the recovery policy rather than manufacturing that guarantee in the client.

Retry reads retained graph-owned input rather than the current form. Edit discards graph-owned intent only through a domain-named transition, then lets the form clear applicable feedback. A purely local draft reset needs no graph action.

Avoid a generic workflow wrapper, attempt base class, proxy result holder, or duplicated form copy of the attempt state. The workflow owns the semantics of its acceptance and retry contract.

## Submission locks and late settlement

Use a lock to preserve mutation integrity, because disabling a form is not a general error-handling strategy.

When caller cancellation can release Frond action busy state before outbound work settles, keep the necessary closed attempt state in the Node incarnation. Do not infer that a mutation is safe to repeat merely because the caller's action is no longer busy.

If React reads a computed lock or recovery projection from that state, make its underlying state observable. A computed getter over opaque mutable internals can retain an unlocked cached value. Do not add a second executing flag or mirror attempt phases in the form.

| Disposition | Lock policy |
| --- | --- |
| Local issue or definite backend validation rejection | Editable; render typed correction feedback |
| Pending mutation | Locked while remote disposition is unresolved |
| Confirmed accepted mutation | Locked until an explicit permitted new-attempt transition |
| Unknown outcome with an idempotency/retry contract | Lock new submission; offer only the declared exact-input retry |
| Definite technical failure | Editable only when the declared policy makes a fresh attempt safe |

A definite rejection settling after caller interruption may expose a closed unlocked recovery state. Present that state directly; do not reinterpret the generic operation-failure channel as rejection.

Introduce this private state only for the workflow's actual acceptance or exclusion contract. Frond remains the owner of generic pending, cancellation, and operation-failure mechanics.

## Latest-input work

Keep supersession with the workflow, because both dispatch order and settlement order can differ from draft edit order.

The form prepares each fee preview or calculation snapshot. The workflow cancels
superseded work before dispatching the next snapshot and propagates its
operation signal.

Before applying a private awaited outcome, check supersession and mutate through
the form engine's boundary. A private fee preview may stay in the form when only
that form consumes it. When another graph consumer needs it, make it graph-owned
instead; do not mirror both copies.

Cancellation remains cancellation rather than an expected fee preview error.
Reusing an old queued fee preview or swallowing cancellation can apply a result
for an obsolete draft.

## Contract evidence

Establish the workflow contract before selecting tests; missing acceptance or recovery policy cannot be supplied by a generic test matrix.

| Contract question | Evidence owner |
| --- | --- |
| Does preparation validate complete command input and detach it from later edits? | Pure form test |
| Does the submit binding preserve exact input and real completion? | One form submission connection |
| What admits or excludes overlapping work, including cross-action work? | Real workflow Node on the Frond harness |
| What happens before acceptance, after acceptance, and on unknown outcome? | Workflow harness with controlled dependency settlement |
| Do input, identity, and acceptance knowledge survive staged-result rollback? | Workflow harness when that recovery contract exists |
| Which reconciliation and handoffs are required, and when is the result truthful? | Workflow harness with declared dependency overrides |
| Does keyboard submission, observation, or routing have a separate contract? | Focused host/browser evidence |

Start graph execution from prepared fixtures. Add lifecycle cases for distinct released-capability behavior, not merely to prove construction, disposal hooks, or reacquisition.

Use the repo's test runner and Frond harness. Keep transport serialization proof at the transport boundary and avoid duplicating the workflow's result matrix through form or browser interactions.
