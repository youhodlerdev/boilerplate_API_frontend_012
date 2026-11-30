# Resource consistency

## Contents

- Canonical facts and ready results
- Retention boundaries
- Validity and commit metadata
- Replacement staging
- Identity-preserving patches
- Action ownership and admission
- Remote acceptance and uncertain outcomes
- Cross-Resource reconciliation
- Persistence
- Consistency evidence

## Canonical facts and ready results

Give each Resource one canonical fact or narrow domain projection, because combining unrelated state obscures identity and reconciliation.

Keep pending, acquisition failure, operation failure, and validity in Frond state. A ready result contains domain data rather than a second loading or stale-state protocol.

Distinguish a successful empty collection from failure converted into emptiness.

**Do**

```ts
const response = await ctx.deps.transport.result.client.orders.list.query(
  query,
  {signal: ctx.signal}
);

return deserialize(OrderResponse, response);
```

**Do not**

```ts
try {
  const response = await ctx.deps.transport.result.client.orders.list.query(
    query,
    {signal: ctx.signal}
  );

  return deserialize(OrderResponse, response);
} catch {
  return [];
}
```

An `available`/`not-found` ready union requires an explicit domain contract. Transport status alone does not establish that meaning.

Do not add a mutable result holder, renderer cache, or copied dependency result to keep data readable.

## Retention boundaries

Limit retention promises to a still-valid ready incarnation, because internal object existence does not establish public readability.

| Transition | Consumer contract |
| --- | --- |
| Same-incarnation background refresh pending | Previous committed result remains readable |
| Staged replacement fails or is cancelled | Previous committed result remains unchanged |
| Accepted-query replacement succeeds | Query and response become readable together |
| Args update begins | New request args may be visible before response commit |
| Expiration, eviction, dependency invalidation, new identity, or runtime closure | Follow "Validity and commit metadata" and installed readiness semantics |

Result retention does not prove argument rollback. Verify installed `updateArgs` failure and cancellation semantics before promising that args return to their previous value.

Keep the accepted selector in the result whenever consumers require query/response agreement. Do not derive accepted labels, pagination, or Live selection from pending args.

A route change does not itself clear canonical data. Presentation lifetime and Resource validity remain separate decisions.

## Validity and commit metadata

Declare validity on the descriptor with `resultValidity`, because consumers
read freshness from Frond state rather than from the domain result.

| Policy | Meaning |
| --- | --- |
| `{_tag: 'Static'}` (default) | Never ages |
| `{_tag: 'Manual'}` | The driver sets validity through `ctx.setResultValidity` or a commit |
| `{_tag: 'TimeBound', staleAfter, expireAfter}` | The runtime ages the result from its load time; both take an Effect `Duration.Input`, and `expireAfter` may not precede `staleAfter` |

Read `Current`, `Stale`, and `Expired` separately from domain state. A stale
result stays readable; an expired result invalidates readiness and follows the
runtime's re-acquire path.

Return `Frond.resultCommit(value, {validity, loadedAt})` from acquire when the
value and its metadata must commit together. Pass the source timestamp as
`loadedAt` for cached or replayed data, because `TimeBound` ages from
`loadedAt` and would otherwise treat old data as freshly fetched.

```ts
acquire: Frond.Driver.Acquire(async ctx => {
  const cached = await ctx.deps.quoteCache.result.read(ctx.args.pair);

  return Frond.resultCommit(deserialize(QuoteResponse, cached.payload), {
    loadedAt: cached.storedAt,
  });
}),
```

Equal replacement and reference identity differ by release:

- Frond 0.5: a successful replacement commits the returned or staged object as
  it is; equal data does not keep the previous reference.
- Frond 0.6: a successful refresh, or a re-acquire after expiry, keeps the
  previous result reference when the next result is plain data equal to it.
  Plain data is ordinary arrays and objects with only data properties. Distinct
  class instances are never equated structurally, but identical references
  compare equal, including a shared class-instance field inside two otherwise
  equal plain envelopes.

On either release, do not require a new reference or a render for every
replacement, and do not expect in-place mutation of an ordinary serializr class
to be observable. Direct observable writes need readers that follow the
`observer` rule in the `frond-app-composition` skill's "React boundary".

## Replacement staging

Complete acquisition, hydration, and required semantic validation before staging replacement, because mutating committed models bypasses rollback.

Acquire returns the initial value. Refresh and action drivers commit replacement with `ctx.setResult`; their return values do not replace the result.

The fragments below are refresh-driver bodies.

**Do**

```ts
const response = await ctx.deps.transport.result.client.listBalances({
  signal: ctx.signal,
});

const next = deserialize(BalanceResponse, response);
ctx.setResult(next);
```

**Do not**

```ts
ctx.result.splice(0);

const response = await ctx.deps.transport.result.client.listBalances({
  signal: ctx.signal,
});

ctx.result.push(...deserialize(BalanceResponse, response));
```

Build replacement trees separately. Attach every required live capability before commit, including capabilities used only by nested models.

A successful remote mutation followed by hydration failure is still remotely accepted. Treat that case as reconciliation failure rather than permission to repeat the mutation.

## Identity-preserving patches

Use complete replacement by default. Preserve model identity only for a proven consumer or performance contract, because sharing class instances with staging removes ordinary rollback protection.

Before opting in, establish:

- Which consumer requires stable model identity.
- How membership additions and removals behave.
- Which fields remain observable.
- How the installed Frond non-plain clone policy treats class instances.
- Which failures can occur before mutation begins.
- Whether rollback or identity preservation takes priority.

With `resultPatch.nonPlainClone: 'share'`, the recipe and committed result share class instances. A thrown recipe cannot undo mutations already made to those instances.

Finish external work, hydration, validation, and matching before `ctx.patchResult`. Keep the recipe synchronous, total, and non-throwing. Wrap observable field mutations in one MobX `runInAction`, because Frond staging does not itself make those mutations a MobX action.

Use a domain clone when rollback matters more than preserving identity. Do not adopt shared-reference patching merely because models are observable.

## Action ownership and admission

Place an action with the owner of its domain meaning, because asynchronous work alone does not justify another Node.

| Operation | Owner |
| --- | --- |
| Mutation of one query family or canonical snapshot | Its Resource |
| Editable input, validation, submission sequencing, or fee preview acceptance | Form-owning Node |
| External capability operation | Its Service |
| Sequencing and reconciliation across owners | Workflow owner |
| Independent command without an existing semantic owner | Smallest meaningful action-owning Node |

Choose admission for the operation's meaning. Queued independent updates can derive from the result committed by the preceding accepted update. Latest-input calculations should cancel obsolete work in the consuming workflow before dispatching the next prepared input.

Use rejecting admission at the Resource when overlap is invalid. Do not preserve obsolete calculations in a queue or move form debounce state into the Resource.

Optimistic state requires an explicit domain requirement. Its canonical Resource owns commit, rollback, and reconciliation; React does not splice canonical collections locally.

## Remote acceptance and uncertain outcomes

Treat remote acceptance as the point after which retry targets reconciliation, because repeating an accepted mutation can duplicate its effect.

Classify failures once at the transport boundary using typed error codes and the repo's exhaustive matcher where exhaustive policy is required. Do not classify from message substrings or HTTP status alone.

| Known outcome | Workflow response |
| --- | --- |
| Definite rejection | Follow the operation's rejection and retry policy |
| Confirmed acceptance; reconciliation succeeds | Present accepted state |
| Confirmed acceptance; reconciliation fails | Preserve acceptance and retry reconciliation |
| Remote outcome unknown | Resolve uncertainty under the operation's contract before repeating it |

Cancellation describes local operation lifetime. It does not prove that a server rejected a mutation already sent.

If a mutation supplies the complete authoritative next snapshot, commit it. If it returns no snapshot, derive the next value only when its contract fully determines that value; otherwise reconcile explicitly.

## Cross-Resource reconciliation

Choose reconciliation at the workflow requiring it, because dependency edges do not imply refresh propagation.

Record these decisions for each potentially outdated Resource:

| Question | Decision |
| --- | --- |
| Which fact changed? | Name its canonical Resource |
| Does the consumer need the new value immediately? | State the domain requirement |
| What makes it current? | Awaited refresh, existing live delivery, next demand, or intentionally unchanged |
| What if synchronization fails? | Define accepted-state behavior and the retry target |

Use `ctx.refreshDep(...)` when the owner already has a real dependency relationship and immediate consistency requires refresh. Do not add a dependency solely to manufacture refresh propagation.

A failed follow-up refresh retains that Resource's previous ready snapshot while valid. It does not undo the remote mutation.

Signals can announce that something happened. They do not establish Resource truth or replace a reconciliation decision.

## Persistence

Separate the string capability from persisted domain policy, because storage failures and domain interpretation have different owners.

The storage Service owns external construction, string access, and platform failures. The Resource owns the key, schema, version, migration, corruption/default policy, deletion, and committed value.

Use the repo's schema library at the persisted untyped ingress. Keep persistence contracts independent of generated backend types exported through a sibling Resource.

Distinguish missing data from malformed data. A default for an absent key does not imply that corrupt JSON, invalid fields, or unsupported versions should silently become that default.

Persist or delete before committing the next result. A write or delete failure retains the exact prior committed value.

Keep device and server facts separate when their lifetimes differ. Put any synchronization between them on the workflow owner rather than silently mirroring one Resource into another.

## Consistency evidence

Use controlled completions in the Frond harness to verify the owner contract:

- Pending replacement preserves the committed value.
- Failure or cancellation preserves both value and model identity when retention is promised.
- Successful replacement commits a complete snapshot.
- Accepted query and response stay paired.
- Accepted mutation followed by refresh failure cannot repeat the mutation.
- Unknown remote outcome remains distinct from definite rejection.
- Persistence write and deletion failures retain the exact prior value.
- Identity-preserving patches satisfy their membership, observation, and failure contract.

Test added policy at its owner. Do not reproduce Frond's generic staging or validity implementation in each Resource suite.
