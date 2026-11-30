# Composition examples

## Contents

- Runtime construction
- Direct graph dependencies
- Capability results and cleanup
- Observable dependency projections
- React observation
- Session results
- Host intent
- Persistence ownership

## Runtime construction

Construct the runtime outside React render and provide it once; renderer remounts do not define application lifetime.

**Do**

```tsx
import * as Frond from '@frondruntime/core';
import {FrondProvider} from '@frondruntime/react';
import type {ReactNode} from 'react';

export function createApplicationRuntime({specOverrides}: {
  specOverrides?: Frond.Runtime.RuntimeOptions['specOverrides'];
} = {}) {
  return Frond.createRuntime({
    specOverrides,
    // Production sinks and channels are set here, not by callers.
  });
}

export function ApplicationRoot({runtime, children}: {
  runtime: ReturnType<typeof createApplicationRuntime>;
  children: ReactNode;
}) {
  return <FrondProvider runtime={runtime}>{children}</FrondProvider>;
}
```

Call the factory once in production host bootstrap and pass its runtime to the
root. Tests call the same factory with construction-time `specOverrides` and
dispose their fresh runtime after use. Add explicit disposal or replacement
policy at the composition root when the host needs it.

**Do not**

```tsx
export function ApplicationRoot({children}: {children: ReactNode}) {
  const runtime = Frond.createRuntime();

  return <FrondProvider runtime={runtime}>{children}</FrondProvider>;
}
```

Constructing during render can create runtimes that the host neither retains nor disposes.

## Direct graph dependencies

Declare the real owner as the dependency; a forwarding Node adds identity and lifetime without adding responsibility.

**Do**

```ts
import * as Frond from '@frondruntime/core';
import {ApiTransportService} from '@app/transport';

const dependencies = Frond.dependencies(() => ({
  transport: Frond.dep(ApiTransportService, Frond.Args.none),
}));
```

**Do not**

```ts
import * as Frond from '@frondruntime/core';
import {ApiTransportPortNode} from '@app/transport-port';

const dependencies = Frond.dependencies(() => ({
  transport: Frond.dep(ApiTransportPortNode, Frond.Args.none),
}));
```

A Node that only forwards the transport result or methods is not a new owner. Replace the declared transport dependency through the harness when testing.

## Capability results and cleanup

Return the canonical generated client and keep its close handle private; copied procedures create a second transport contract.

The private `createGeneratedClient` function below represents the application's existing client constructor.

**Do**

```ts
import * as Frond from '@frondruntime/core';
import {EnvironmentService} from '@app/environment';
import {createGeneratedClient} from './leaf';

type ApiTransportSpec = Frond.NodeSpec<{
  readonly mode: 'async';
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly deps: {
    readonly environment: Frond.Dep<typeof EnvironmentService>;
  };
  readonly result: Readonly<{
    client: ReturnType<typeof createGeneratedClient>['client'];
  }>;
}>;

export class ApiTransportService
  extends Frond.NodeBase<ApiTransportSpec> {
  static readonly spec = Frond.serviceSpec.async<ApiTransportSpec>({
    tag: Frond.tag('app/transport'),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(() => ({
      environment: Frond.dep(EnvironmentService, Frond.Args.none),
    })),
    acquire: Frond.Driver.Acquire(ctx => {
      const generated = createGeneratedClient({
        apiBaseUrl: ctx.deps.environment.result.apiBaseUrl,
      });

      ctx.disposers.add(generated.close);
      return {client: generated.client};
    }),
  });
}
```

The private constructor owns cleanup if construction fails before it returns. Register cleanup as soon as each acquired handle becomes available.

**Do not**

Replace the result in that acquire driver with a copied procedure:

```ts
return {
  listOrders: (signal: AbortSignal) =>
    generated.client.orders.list.query(undefined, {signal}),
};
```

The copied method loses the generated client as the consumer contract. A result containing an actual external capability differs from a function bag that renames dependency operations.

## Observable dependency projections

Derive live projections from declared dependencies; copying them during acquire freezes the projection at that acquisition.

These are excerpts from an owner that declares an `orders` Resource dependency.

**Do**

```ts
@computed
get orderCount(): number {
  return this.deps.orders.result.length;
}
```

Import `computed` from MobX and follow the repo's decorator configuration.

**Do not**

```ts
acquire: Frond.Driver.Acquire(ctx => ({
  orderCount: ctx.deps.orders.result.length,
})),
```

The copied count does not become a live projection when the dependency later changes. A deliberately prepared immutable command input is different: it captures one operation's input rather than presenting live state.

## React observation

Keep model references until the smallest `observer` that renders their fields; the observer performing the read owns the subscription.

**Do**

```tsx
import {observer} from 'mobx-react-lite';

type Order = Readonly<{
  id: string;
  label: string;
}>;

const OrderRow = observer(({order}: {order: Order}) => (
  <li>{order.label}</li>
));

export const OrdersList = observer(
  ({orders}: {orders: readonly Order[]}) => (
    <ul>
      {orders.map(order => (
        <OrderRow key={order.id} order={order} />
      ))}
    </ul>
  ),
);
```

The list observes membership and identity. Each row observes its displayed fields.

**Do not**

```tsx
export const OrdersList = observer(
  ({orders}: {orders: readonly Order[]}) => {
    const rows = orders.map(order => ({
      id: order.id,
      label: order.label,
    }));

    return (
      <ul>
        {rows.map(row => <li key={row.id}>{row.label}</li>)}
      </ul>
    );
  },
);
```

The projection subscribes the list to every label. A parent `observer` also does not observe reads performed inside an ordinary child component, and a Frond hook does not replace MobX observation.

## Session results

Expose a closed authorized/unauthorized result with a protected authorization capability; booleans and raw credentials admit inconsistent states and leak authority.

`Authorization` is the Session owner's domain type over the repo's protected-value abstraction.

**Do**

```ts
import type {Authorization} from './Authorization';

type SessionResult =
  | Readonly<{type: 'unauthorized'}>
  | Readonly<{
      type: 'authorized';
      payload: Readonly<{authorization: Authorization}>;
    }>;
```

**Do not**

```ts
type SessionResult = Readonly<{
  isAuthorized: boolean;
  accessToken: string | undefined;
  authorizationGeneration: number;
}>;
```

Protected Resources depend on authenticated transport. Session replacement uses the installed runtime's supported atomic transition, rather than credential-bearing args or generation counters.

## Host intent

Keep a React-born capability behind a sealed intent Node and a composition-root bridge; the graph decides the operation while the bridge owns host execution.

**Do**

For navigation, let the intent Node own destination, identity, admission, ordering, and acknowledgement policy. Let the bridge observe the selected intent, execute it in a host effect keyed by identity, and report its outcome.

**Do not**

Return the router from a Node, pass it through graph args, or install it through bind/unbind methods. Those shapes make renderer lifetime an input to ordinary graph ownership.

Use the host's actual completion contract:

| Observation | Required behavior |
| --- | --- |
| Host returns meaningful settlement | Acknowledge after that settlement |
| Host only dispatches synchronously | Define acknowledgement at dispatch |
| A settled intent is observed again | Do not execute it again |
| Another intent appears before an earlier completion | Acknowledge the completed identity, not whichever intent is current |
| Host execution fails | Report failure to the intent owner |
| Route access is denied | Apply the router guard or redirect before protected content renders |

## Persistence ownership

Keep the storage Service limited to its external capability; domain persistence policy belongs to the persisted domain owner.

**Do**

For a synchronous string store, a narrow capability can be:

```ts
type KeyValueStorage = Readonly<{
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  delete(key: string): void;
}>;
```

An asynchronous store retains its native asynchronous contract. The persisted Settings owner owns its key, schema, defaults, version, migration, corruption policy, deletion, and committed result.

**Do not**

Turn the storage capability into a domain repository:

```ts
type KeyValueStorage = Readonly<{
  loadSettings(): Settings;
  migrateSettings(): void;
  resetEveryDomain(): void;
}>;
```

A storage Service does not acquire ownership of domain schemas because several domains use the same device storage.
