# Resource model examples

## Contents

- Typed acquisition
- Direct results
- Identity
- Query ownership
- Accepted query replacement
- Mutation responses
- Owner-level evidence

## Typed acquisition

Declare the transport as a graph dependency and forward `ctx.signal` through the client's native cancellation option, because Frond owns interruption and staged commits.

The application imports below stand for the consuming repo's existing owners; they do not prescribe new packages. `@app/decimal` is the repo's decimal type and its shared converter for decimal strings. Application procedure names illustrate typed client members.

Keep money and decimal amounts received as decimal strings in the repo's
decimal type; revive them with the shared converter rather than narrowing them
to `number`. Use `number` for counts or indices within their declared safe
range.

**Do**

```ts
import * as Frond from '@frondruntime/core';
import {deserialize, primitive, serializable} from 'serializr';
import {decimal, type Decimal} from '@app/decimal';
import {BalanceTransportService} from '@app/transport';

class BalanceResponse {
  @serializable(primitive())
  id!: string;

  @serializable(decimal())
  available!: Decimal;
}

type BalancesSpec = Frond.NodeSpec<{
  readonly mode: 'async';
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly deps: {
    readonly transport: Frond.Dep<typeof BalanceTransportService>;
  };
  readonly result: ReadonlyArray<BalanceResponse>;
}>;

export class BalancesResource extends Frond.NodeBase<BalancesSpec> {
  static readonly spec = Frond.resourceSpec.async<BalancesSpec>({
    tag: Frond.tag('app/balances'),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(() => ({
      transport: Frond.dep(BalanceTransportService, Frond.Args.none),
    })),
    acquire: Frond.Driver.Acquire(async ctx =>
      deserialize(
        BalanceResponse,
        await ctx.deps.transport.result.client.listBalances({
          signal: ctx.signal,
        })
      )
    ),
  });
}
```

**Do not**

```ts
acquire: Frond.Driver.Acquire(async ctx => {
  const response = await ambientClient.listBalances();

  if (ctx.signal.aborted) {
    throw new Error('Request aborted');
  }

  return deserialize(BalanceResponse, response);
});
```

The second form hides the capability dependency and reconstructs cancellation after transport has already run. Keep transport errors intact unless the Resource owns a stable domain translation.

Trust generated typed output. Decode at the owning untyped ingress rather than widening successful output to `unknown` and rebuilding its contract in every Resource.

## Direct results

Return the hydrated model collection directly, because a mutable holder creates a second result authority.

**Do**

```ts
const balances = useNode(BalancesResource, Frond.Args.none);
return <span>{balances.result.length}</span>;
```

**Do not**

```ts
class BalancesState {
  constructor(public items: ReadonlyArray<BalanceResponse>) {}

  replace(items: ReadonlyArray<BalanceResponse>) {
    this.items = items;
  }
}

// Returning this holder makes its mutations independent of Frond commits.
return new BalancesState(hydratedBalances);
```

Keep commands on `actions`. A getter returning `this.result` unchanged only renames Frond's public result.

## Identity

Key the identities that need to coexist, because a request parameter is not automatically a graph identity.

The following fragments belong in the installed spec shape.

**Do**

```ts
// One current list query.
key: () => Frond.Key.singleton(),

// Several independently addressable details.
key: args => Frond.Key.structure({id: args.id}),
```

**Do not**

```ts
// Ordinary controls accidentally create a Resource family.
key: args => Frond.Key.structure({
  search: args.search,
  page: args.page,
  sort: args.sort,
}),
```

Project identity fields explicitly instead of passing complete args to `Frond.Key.structure`. A later pagination or presentation field should not silently change identity.

Normalize identity once at untyped ingress with the repo's schema library. Canonical typed callers pass the result unchanged; Resources do not add casing alternatives or lookup fallbacks.

## Query ownership

Choose the query-changing surface by who owns acceptance, because updating request args and accepting a result are different operations.

| Requirement | Surface |
| --- | --- |
| Caller changes inputs on one identity; dependency identities remain fixed | Installed `updateArgs` |
| Resource accepts a prepared query and its response together | Domain-named action such as `applyQuery` |
| Several query results remain independently retained | Distinct stable keys |

A singleton owns one current query. Two retained panels with independent queries cannot continuously overwrite the same singleton's args.

Do not expose runtime handles to another graph owner merely so it can reproduce query replacement. Let that owner dispatch the Resource's action.

## Accepted query replacement

Keep draft input in the form and accepted query and rows in one Resource result, because pending args may change before a response commits.

```ts
type OrdersQuery = Readonly<{
  status: 'open' | 'complete';
  page: number;
}>;

type OrdersSnapshot = Readonly<{
  acceptedQuery: OrdersQuery;
  rows: ReadonlyArray<OrderResponse>;
}>;
```

The following fragments are action-driver bodies; use the installed action declaration and its inferred context type.

**Do**

```ts
const response = await ctx.deps.transport.result.client.orders.list.query(
  query,
  {signal: ctx.signal}
);

const next: OrdersSnapshot = {
  acceptedQuery: query,
  rows: deserialize(OrderResponse, response),
};

ctx.setResult(next);
```

**Do not**

```ts
ctx.setResult({
  acceptedQuery: query,
  rows: ctx.result.rows,
});

const response = await ctx.deps.transport.result.client.orders.list.query(
  query,
  {signal: ctx.signal}
);

ctx.setResult({
  acceptedQuery: query,
  rows: deserialize(OrderResponse, response),
});
```

The second form stages acceptance before acquisition and hydration have succeeded. Prepare the complete replacement before calling `ctx.setResult`.

During a valid same-incarnation replacement, consumers keep reading the previous accepted pair while work is pending, failed, or cancelled. Do not promise that retention across expiration, eviction, or runtime closure.

## Mutation responses

Commit a complete authoritative mutation response directly, because reading the same state again introduces another failure boundary.

**Do**

```ts
const response = await ctx.deps.transport.result.client.settings.update.mutate(
  patch,
  {signal: ctx.signal}
);

ctx.setResult(deserialize(SettingsResponse, response));
```

**Do not**

```ts
await ctx.deps.transport.result.client.settings.update.mutate(
  patch,
  {signal: ctx.signal}
);

const response =
  await ctx.deps.transport.result.client.settings.current.query(
    undefined,
    {signal: ctx.signal}
  );

return deserialize(SettingsResponse, response);
```

The second form discards the authoritative response, adds a readback, and only returns caller output. An action return value does not commit the Resource result.

If the mutation returns no snapshot, derive the accepted next value only when the operation contract fully determines it. Otherwise choose explicit reconciliation.

## Owner-level evidence

Use the Frond harness with the real Resource and declared dependency overrides. Use the repo's test runner; test-runner choice does not change the Resource contract.

For `BalancesResource`, verify acquisition forwards the operation signal and exposes hydrated balances directly.

For `applyQuery`, control request completion and verify:

- The Resource identity stays stable.
- Pending work retains the exact previous accepted query and rows.
- Success replaces query and rows together.
- Failure, cancellation, and hydration failure leave the previous committed value untouched while the incarnation remains valid.
- Independently retained queries use separate identities.

For mutation actions, distinguish committed Resource state from caller return values and remote acceptance from later reconciliation.

See the `frond-runtime-testing` skill for harness composition.
