# Test ID contracts

## Contents

- Identity and naming
- Finite variants
- Open-domain identity
- Repeated controls
- Responsive presentations and portals
- Forwarding to the rendered host
- Accessibility evidence
- Reachability and coverage
- Contract migrations

## Identity and naming

Prefer role and accessible name, then label or accepted visible text. Add a test ID when those semantics cannot distinguish the target honestly.

Use lowercase kebab-case for the static part of an ID, such as `app-profile-email-copy`. Describe domain intent rather than layout position, styling, or component implementation. Preserve documented casing for an interpolated domain identity.

Define IDs at the production component or domain owner. Keep expected literals independent in browser tests, because importing production constants lets both sides change without exposing contract drift.

**Do**

```ts
const copy = page.getByTestId('app-profile-email-copy');
```

**Do not**

```ts
import {PROFILE_EMAIL_COPY_ID} from '@app/profile';

const copy = page.getByTestId(PROFILE_EMAIL_COPY_ID);
```

Playwright is one browser-runner choice; use the repo's existing runner and
fixtures. Browser snippets below assume its `page` and `expect` bindings. Supply
`labels` from the existing catalog for the scenario locale through suite setup.
Use the fixture's record identity when resolving complete row labels.

## Finite variants

Represent a finite variant union with an exhaustive dictionary of complete literals, because a transformed variant hides the emitted contract and can silently change it.

**Do**

```ts
type OrderFilter = 'pending' | 'completed';

const filterTestIds = {
  pending: 'app-orders-filter-pending',
  completed: 'app-orders-filter-completed',
} satisfies Record<OrderFilter, string>;
```

**Do not**

```ts
type OrderFilter = 'pending' | 'completed';

const filterTestId = (filter: OrderFilter): string =>
  `app-orders-filter-${filter}`;
```

Keep the dictionary beside its owner. Each finite ID should be searchable verbatim in production source. Do not add a computed fallback for a missing dictionary entry; extending the domain union should expose the missing decision.

## Open-domain identity

Interpolate an identity only when the domain is open and the accepted contract requires that identity in the ID, because server-defined identities cannot be exhaustively listed in source.

Keep one complete template at the owner. Preserve opaque identity spelling; document any accepted casing normalization rather than deriving it from a display label.

**Do**

```tsx
type Order = {
  readonly id: string;
  readonly title: string;
};

function OrderIdentity({order}: {readonly order: Order}) {
  return (
    <span data-testid={`app-orders-row-${order.id}`}>
      {order.title}
    </span>
  );
}
```

**Do not**

```tsx
function OrderIdentity({order}: {readonly order: Order}) {
  return (
    <span data-testid={`app-orders-row-${order.title.toLowerCase()}`}>
      {order.title}
    </span>
  );
}
```

An opaque order ID, server-defined option key, or page number can be an open domain. A closed status union remains finite even when its values arrive from a server.

Keep construction at the owner rather than introducing a global registry or generic prefix builder.

## Repeated controls

Use a static repeated child ID inside an unambiguous entity root when the child needs no independent domain identity, because the root already identifies the instance.

**Do**

```ts
const order = page.getByRole('row', {name: labels.orderRow({id: 'A17', status: 'pending'})});
const cancel = order.getByTestId('app-order-cancel');

await cancel.click();
await expect(
  page.getByRole('row', {name: labels.orderRow({id: 'A17', status: 'cancelled'})}),
).toBeVisible();
```

**Do not**

```ts
await page.getByTestId('app-order-cancel').nth(0).click();
```

If the entity identity is unavailable accessibly, identify the entity root with its accepted open-domain ID and keep its child controls scoped beneath it. A multi-match locator requires better scope or identity.

## Responsive presentations and portals

Reuse the same leaf ID across responsive presentations of the same element. Scope to the active owner when both presentations remain mounted, because hidden responsive content can still match a page-wide locator.

**Do**

```ts
const editor = page.getByRole('dialog', {name: labels.editOrder});
const submit = editor.getByTestId('app-order-submit');

await expect(submit).toBeVisible();
await submit.click();
await expect(page.getByText(labels.orderUpdated)).toBeVisible();
```

**Do not**

```ts
await page.getByTestId('app-order-submit').nth(0).click();
```

Document distinct owner roots when accessible regions cannot identify the active presentation. For example, `app-orders-panel` and `app-orders-sheet` can scope the same `app-order-submit` leaf.

Use distinct leaf IDs only when the accepted scenario needs a distinction that owner scope cannot express. Coexisting presentations alone do not justify new leaf IDs.

Select portalled options within the active popup, because portal content may sit outside the trigger's DOM subtree. Trace the option ID to its rendered host; adding an ID to the trigger does not identify its options.

## Forwarding to the rendered host

Place each ID on the actual asserted control or value, because a wrapper ID does not establish the identity of its descendants.

Add a descendant ID prop only when consumers need different values. Otherwise keep a static literal inside the owning component and scope its instances.

**Do**

```tsx
type TextFieldProps = {
  readonly label: string;
  readonly inputTestID: string;
};

function TextField({label, inputTestID}: TextFieldProps) {
  return (
    <label>
      {label}
      <input data-testid={inputTestID} />
    </label>
  );
}
```

**Do not**

```tsx
function TextField({label, inputTestID}: TextFieldProps) {
  return (
    <label data-testid={inputTestID}>
      {label}
      <input />
    </label>
  );
}
```

On React Native web, `testID` is exposed as `data-testid`. Trace forwarding through shared components and portal render paths rather than assuming that accepting a prop establishes its host placement.

For a library-owned input without a public ID prop, identify its control root and use the unique role inside it. For example, a slider root can contain the keyboard target identified by `getByRole('slider')`; pointer targets may use deliberate track or thumb anchors. Do not mutate library DOM to inject selectors.

## Accessibility evidence

Supplement test-ID selection with role, accessible name, and visible-outcome assertions where applicable, because stable identity does not establish accessibility.

**Do**

```ts
const save = page.getByTestId('app-profile-save');

await expect(save).toHaveRole('button');
await expect(save).toHaveAccessibleName(labels.saveProfile);
await save.click();
await expect(page.getByText(labels.profileSaved)).toBeVisible();
```

**Do not**

```ts
await page.getByTestId('app-profile-save').click();
```

Keep accessible names user-facing. Do not replace them with automation identifiers to make locators unique.

## Reachability and coverage

Inventory reachable controls and their rendering conditions, because source assignments count forwarding sites and branches rather than mounted, distinct controls.

| Target | Contract and condition to record |
| --- | --- |
| Input | Actual editable host; distinguish its surrounding field root. |
| Field error | Visible field feedback; distinguish operation errors. |
| Value and copy action | Separate targets when both are independently asserted. |
| Empty state | Selected empty branch; distinguish loading and retained hidden content. |
| Clear, remove, retry, or options action | Nested host and the condition that renders it. |
| Overlay Back, dismissal, or drag handle | Active overlay scope; record host-specific availability. |
| Popup option | Active popup scope and portal forwarding. |
| Slider | Scoped pointer anchors and the unique keyboard role. |

Classify source discovery hits as reachable controls, forwarding wrappers, elements without an independent action, unused variants, or vendor-owned UI. An unused library variant does not establish application coverage.

For vendor-owned UI, use its public accessibility or automation contract. Cover the application's launch control and host scope without injecting selectors into vendor internals.

Check each new ID reaches its host and is unique within its locator scope in relevant mounted states. Source inventory cannot establish visibility, successful interaction, or browser acceptance.

## Contract migrations

Preserve existing IDs until the accepted contract changes. Update consumers and record the old-to-new locator migration together, because an unrecorded rename breaks automation outside the immediate implementation.

Record an absent UI contract separately. Do not add hidden values, unused ID props, or new behavior merely to satisfy a stale selector requirement.

A selector repair identifies existing behavior; a missing visible value or recovery action requires a product behavior decision.
