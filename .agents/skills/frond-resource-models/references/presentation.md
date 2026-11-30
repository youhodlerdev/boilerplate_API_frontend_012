# Resource presentation

## Contents

- Raw values and computed presentation
- Serializr field mechanics
- Converter selection
- Live hydration context
- Nested hydration and schema ownership
- Synchronous hydration
- Domain derivations
- Parameterized derivations
- Collection observation
- Presentation evidence

## Raw values and computed presentation

Keep canonical raw fields alongside computed display getters, because formatted strings cannot safely serve calculations, requests, keys, persistence, or domain comparisons.

The presentation path is typed transport output, hydration, observable response model, Resource result, leaf observer, then plain component props. A separate presentation object is not the default.

Use a computed getter when it derives or formats a value. Render an unchanged canonical field directly instead of introducing aliases such as `idFormatted`.

Keep precision, sign, notation, locale, and time zone in the application's formatting policy. Search existing domain formatters and dependency capabilities before adding another formatter.

Static UI text and render-local clocks stay with their presentation owner. A time-dependent domain rule can read a narrow live clock capability from its model context; the formatter still owns calendar-relative display policy.

## Serializr field mechanics

Decorate every response field explicitly, because serializr constructs the model and then hydrates fields through its schema.

Use definite assignment for required hydrated scalar fields. Initialize
observable collections at declaration with `[]` so their MobX atom exists
before hydration or Live demand binding. Nullable fields can start at `null`;
use `?` for optional fields.

**Do**

```ts
class ProfileResponse {
  @serializable(primitive())
  id!: string;

  @serializable(optional(primitive()))
  nickname?: string;
}
```

**Do not**

```ts
class ProfileResponse {
  id = '';

  constructor(json: {id: string}) {
    this.id = json.id;
  }
}
```

Keep one class per response shape. Do not combine several endpoint shapes into one class with unrelated optional fields.

Where a response field is mutable and observed, use the repo's MobX annotation/decorator mode. In serializr-compatible legacy decorator code, retain the established order: `@observable` above `@serializable(...)`.

The member fragments below assume that the consuming repo already initializes MobX using its configured mode. Context injection does not initialize MobX.

## Converter selection

Choose conversion from the actual transport output, because a transformer may already have revived the value before hydration.

| Input reaching hydration | Mapping |
| --- | --- |
| String, number, or boolean | `primitive()` |
| Already-revived date or decimal | `raw()` |
| Wire date requiring conversion | `date()` or the repo's shared converter |
| Decimal string | The repo's shared converter and decimal library |
| Nested model | `object(Child)` |
| Nested model collection | `list(object(Child))` |
| Record with arbitrary keys | `object(createSimpleSchema({'*': mapping}))` |
| Optional field | `optional(mapping)` |
| Renamed field | `alias(name, mapping)` |

**Do**

```ts
@serializable(raw())
createdAt!: Date;
```

**Do not**

```ts
@serializable(custom(
  value => value.toISOString(),
  value => new Date(value)
))
createdAt!: Date;
```

The pair assumes transport already returns a `Date`. For a wire value, choose the repo's established conversion instead.

Use `custom(...)` only for a conversion not already owned by transport or a shared converter. Verify actual exports rather than assuming repository converters come from `serializr`.

Let conversion failure fail acquisition or replacement unless the Resource owns a stable domain translation. Context injection does not bypass conversion.

Hydrate arbitrary record values through a wildcard schema, because `raw()` would leave nested values outside model conversion.

```ts
import {createSimpleSchema, object, primitive, serializable} from 'serializr';

class CatalogItem {
  @serializable(primitive())
  id!: string;
}

type ItemsByKey = Record<string, CatalogItem>;

const itemsByKeySchema = createSimpleSchema<ItemsByKey>({
  '*': object(CatalogItem),
});

class CatalogResponse {
  @serializable(object(itemsByKeySchema))
  itemsByKey!: ItemsByKey;
}
```

The wildcard applies its mapping to each record value; choose that mapping using the same transport-value rules as fixed fields.

## Live hydration context

Pass narrow live capabilities to context-dependent models, because copied locale values and translated strings cannot update existing models.

Prefer `withContext` and `deserializeWithContext` for this path. Follow an
explicit instruction from the user to use another
helper; override only this helper preference and retain the same narrow
live-capability contract.

Replace the placeholder `@app/serialization` imports below with the repo's
existing serialization adapter exports; do not install a package with that
name. The capability types illustrate observable reads supplied by their owners.

**Do**

```ts
import {withContext} from '@app/serialization';

type OrderStatus = 'open' | 'complete';

type OrdersContext = Readonly<{
  i18n: Readonly<{
    t: (status: OrderStatus) => string;
  }>;
  dates: Readonly<{
    format: (date: Date) => string;
  }>;
}>;

@withContext
class OrderItem {
  readonly #context: OrdersContext;

  constructor(context: OrdersContext) {
    this.#context = context;
  }

  @serializable(primitive())
  id!: string;

  @observable
  @serializable(primitive())
  status!: OrderStatus;

  @observable
  @serializable(raw())
  createdAt!: Date;

  @computed
  get statusFormatted(): string {
    return this.#context.i18n.t(this.status);
  }

  @computed
  get createdAtFormatted(): string {
    return this.#context.dates.format(this.createdAt);
  }
}
```

**Do not**

```ts
type OrdersContext = Readonly<{
  locale: string;
  statusLabels: Readonly<Record<OrderStatus, string>>;
}>;
```

The second context captures presentation snapshots. Passing an object through a constructor does not make its reads observable; the capability owner supplies observable state and cleanup.

Keep context private and undecorated. Do not pass the runtime, driver context, dependency bag, operation signal, or commit methods.

Models install no listeners to reproduce capability lifetime. A locale change updates observed formatted getters without a request or model replacement when those getters read live observable capabilities.

## Nested hydration and schema ownership

Apply `@withContext` only to context-dependent classes with an owned serializr schema, after property decorators establish that schema.

Preserve serializr-compatible legacy decorators. Do not move constructor injection into a global schema factory that captures a runtime or per-hydration dependencies.

A root need not consume context for its nested models to require it.

```ts
class OrdersResponse {
  @observable
  @serializable(list(object(OrderItem)))
  items: OrderItem[] = [];
}
```

Check the family context explicitly at the Resource boundary, because nested constructor requirements are not inferred from the root constructor.

```ts
import {deserializeWithContext} from '@app/serialization';

const next = deserializeWithContext(
  OrdersResponse,
  response,
  {
    i18n: ctx.deps.i18n,
    dates: ctx.deps.dates,
  } satisfies OrdersContext
);

ctx.setResult(next);
```

Native `object()` and `list(object())` share the hydration context envelope. A converter or helper that starts a separate deserialization tree forwards model context explicitly.

Scope context to each hydration. Keep converter diagnostics on the helper's fresh envelope rather than mutating the supplied context object.

## Synchronous hydration

Finish asynchronous serializr reference lookups before commit, because the context helper's immediate return does not await them.

Hydration context supplies construction dependencies. It does not define identity-preserving updates, authorize patching, or preserve model identity across replacement.

Build and hydrate a complete replacement tree before commit. Attach required catalog capabilities to every replacement tree rather than relying on context attached to the previous result.

Use native `deserialize(Model, data)` when the entire tree is context-free. Do not construct models and assign response fields manually.

## Domain derivations

Put domain grouping, ordering, date bucketing, status, and actionability on models, because a collection component should not recreate domain policy.

Use computed getters for zero-argument observable derivations in the model's configured mode.

**Do**

```ts
@computed
get openOrders(): ReadonlyArray<OrderItem> {
  return this.items.filter(item => item.status === 'open');
}
```

**Do not**

```tsx
const rows = orders.items
  .filter(item => item.status === 'open')
  .map(item => <OrderRow key={item.id} order={item} />);
```

The UI can choose layout and ordering from collection structure, immutable identity, or local interaction. Domain-field-based grouping and ordering stay with the model.

Preserve backend closed states. Adapt a closed state to a widget boolean at the widget boundary rather than replacing the model state with compatibility booleans.

## Parameterized derivations

Use `computedFn` for parameterized observable derivations with one consistent runtime argument count, because its DeepMap rejects mixed arities.

**Do**

```ts
readonly countFor = computedFn(
  (status: OrderStatus, includeArchived: boolean): number =>
    this.items.filter(
      item =>
        item.status === status &&
        (includeArchived || !item.archived)
    ).length
);

// Every call supplies both arguments.
orders.countFor('open', false);
orders.countFor('complete', true);
```

**Do not**

```ts
readonly countFor = computedFn(
  (status: OrderStatus, includeArchived?: boolean): number =>
    this.items.filter(
      item =>
        item.status === status &&
        (includeArchived || !item.archived)
    ).length
);

orders.countFor('open');
orders.countFor('open', false);
```

An optional TypeScript parameter does not make mixed runtime arities valid. Keep an existing varying-arity method plain with an explicit observation/memoization reason until its input contract is closed.

Do not add padding wrappers or manual caches solely to retain the optional positional API.

## Collection observation

Pass model references to row observers and dereference display getters there, because collection-wide display mapping subscribes the list to every row's fields.

**Do**

```tsx
const OrdersList = observer(function OrdersList({
  orders,
}: {
  orders: ReadonlyArray<OrderItem>;
}) {
  return orders.map(order => (
    <OrderRow key={order.id} order={order} />
  ));
});

const OrderRow = observer(function OrderRow({
  order,
}: {
  order: OrderItem;
}) {
  return (
    <div>
      <span>{order.statusFormatted}</span>
      <time>{order.createdAtFormatted}</time>
    </div>
  );
});
```

**Do not**

```tsx
const rows = orders.map(order => ({
  id: order.id,
  status: order.statusFormatted,
  createdAt: order.createdAtFormatted,
}));

return <OrdersTable rows={rows} />;
```

The collection observes membership, order, and immutable identity. Keep immutable identity fields non-observable when identity cannot change during the model lifetime.

Avoid early destructuring, spreading models into props, and `useMemo` projections of observable fields. Form controls can read the raw field they edit.

Let the leaf observer pass plain strings and semantic props into design-system components. Those components do not receive Frond Nodes or serializr models.

Late dereferencing limits subscriptions; it does not preserve model identity discarded by full replacement. Do not add an identity cache to compensate without a proven contract.

## Presentation evidence

Verify live presentation at the boundary that owns it:

- Hydration maps actual transport values correctly.
- Context reaches nested models without leaking into serialized output.
- Changing an observable formatting capability updates an observed getter without refetch.
- Raw values remain available for commands and comparisons.
- The list reads structure and immutable identity; row observers read display getters.
- Replacement trees receive their required capabilities before commit.

Use the repo's test runner and existing formatting policy. Do not reproduce formatter implementations in model tests.
