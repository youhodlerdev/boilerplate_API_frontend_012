# Form workflow examples

## Contents

- Example conventions
- One form per Node incarnation
- Minimal ready result
- Direct observing binding
- One shared field schema
- Immutable preparation
- Driver action boundary
- Expected outcome mapping
- Domain submit command
- Semantic multi-field transition
- Observable derivations
- Shared validation adapter

## Example conventions

Keep the repo's form engine, schema library, and decimal library. These examples use `mobx-react-form` and Effect Schema/Result as concrete choices among several; they do not require a consuming repo to adopt them.

Class bodies and spec fragments omit unrelated declarations. Imports under `@app/<owner>` stand for consuming-repo domain contracts, not packages supplied by this skill.

## One form per Node incarnation

Construct one readonly form after `super()` and register its disposal once with runtime close, because rendering does not own the form lifetime.

**Do**

```ts
import * as Frond from '@frondruntime/core';
import {ProfileForm} from '@app/profile';
import type {ProfileWorkflowSpec} from '@app/profile';

export class ProfileWorkflow extends Frond.NodeBase<ProfileWorkflowSpec> {
  readonly form: ProfileForm;

  constructor() {
    super();
    this.form = new ProfileForm(this);
    this.onRuntimeClose(() => {
      this.form.dispose();
    });
  }
}
```

The form module imports its owner as a type. Register any contractually required clearing in the same cleanup boundary; do not clear a dead form to satisfy a stale test reference.

**Do not**

```tsx
const ProfileSurface = observer(function ProfileSurface() {
  const node = FrondReact.useNode(ProfileWorkflow, Frond.Args.none);
  const form = new ProfileForm(node);
  return <Input value={String(form.$('displayName').value)} />;
});
```

This creates a new draft during rendering instead of using `node.form`.

## Minimal ready result

Keep the form on the Node instance and use the smallest real ready result,
because editable state is not a graph result. Use the `{}` example only when
actions do not stage workflow state. For a workflow that stages acceptance,
declare a result union such as `{type: 'idle'} | {type: 'accepted'; payload:
Order}` and return its idle variant from acquire.

Use `nodeSpec` for the workflow role until installed Frond supplies a dedicated descriptor.

**Do**

```ts
acquire: Frond.Driver.Acquire(() => ({})),
```

**Do not**

```ts
acquire: Frond.Driver.Acquire(ctx =>
  Object.freeze({form: ctx.node.form})
),
```

Freeze only when runtime mutation prevention is a named contract; boilerplate ready results need no freezing.

## Direct observing binding

Read the workflow Node once in the smallest observing Surface and bind controls to fields, because per-field forwarding creates another editable API.

**Do**

```tsx
const ProfileSurface = observer(function ProfileSurface() {
  const node = FrondReact.useNode(ProfileWorkflow, Frond.Args.none);
  const displayName = node.form.$('displayName');

  return (
    <Input
      value={String(displayName.value)}
      onChangeText={displayName.onChange}
      onBlur={displayName.onBlur}
    />
  );
});
```

**Do not**

```tsx
<ProfileSurface
  displayName={node.displayName}
  onDisplayNameChange={node.setDisplayName}
  onDisplayNameBlur={node.blurDisplayName}
/>
```

Add typed form context only for real nested descendants sharing access. Export its Provider and hook as direct named symbols; keep the Node read outside the generic Provider. Observe each descendant that reads observable form state; observe the Provider only if it also reads that state.

## One shared field schema

Define a field schema once and compose it into each applicable command schema, because field feedback and submission preparation need the same scalar authority.

Reuse a canonical scalar schema when the repo already has one. Effect Schema is one choice among several.

**Do**

```ts
const DisplayNameSchema = Schema.Trim.pipe(
  Schema.check(Schema.isMinLength(1))
);

const ProfileSubmissionSchema = Schema.Struct({
  displayName: DisplayNameSchema,
});
```

**Do not**

```ts
const DisplayNameFieldSchema = Schema.Trim.pipe(
  Schema.check(Schema.isMinLength(1))
);

const ProfileSubmissionSchema = Schema.Struct({
  displayName: Schema.String,
});
```

Keep command-specific cross-field constraints on the applicable command schema. Do not replace schema composition with a parallel handwritten validator.

## Immutable preparation

Prepare a named success/failure result from complete command input before dispatch, because later edits cannot change the in-flight command.

Effect Result is one choice among several; use the repo's shared decoder and result contract.

**Do**

```ts
prepareSubmission() {
  return Result.map(
    decodeFormSchema(OrderDraftSchema, {
      itemId: this.$('itemId').value,
      quantity: this.$('quantity').value,
    }),
    draft => ({
      itemId: draft.itemId,
      quantity: draft.quantity.toString(),
    })
  );
}
```

Here the shared quantity schema decodes the draft into the repo's decimal type; preparation performs the single transport projection. Copy nested editable collections too when they are part of the command: readonly typing does not detach shared mutable references.

**Do not**

```ts
prepareSubmission(): OrderSubmission | undefined {
  if (!this.isValid) return undefined;
  return {itemId: this.$('itemId').value, quantity: this.$('quantity').value};
}
```

Dirty and rendered validity are presentation facts, not the command's validation result.

## Driver action boundary

Pass prepared readonly input into a driver action and use declared dependencies, because the action owns external work rather than editable state.

**Do**

```ts
submit: Frond.Driver.Action(async (ctx, submission: OrderSubmission) => {
  const order = await ctx.deps.transport.result.client.orders.mutate(
    submission,
    {signal: ctx.signal}
  );
  ctx.setResult({type: 'accepted', payload: order});
  return {type: 'accepted', payload: order} as const;
}),
```

The transport method is a domain contract. This fragment assumes a declared
idle/accepted result union with an idle acquire result, rather than the
`{}`-only example above. It also assumes no additional reconciliation or host
handoff is required before acceptance can be presented.

**Do not**

```ts
submit: Frond.Driver.Action(async ctx => {
  const quantity = ctx.node.form.$('quantity').value;
  ctx.node.form.clear();
  return ctx.deps.transport.result.client.orders.mutate({quantity});
}),
```

## Expected outcome mapping

Return the real operation promise and apply expected feedback after settlement, because submitting state and editable transitions follow the same operation.

**Do**

```ts
async #submitPrepared(): Promise<void> {
  const prepared = this.prepareSubmission();
  if (Result.isFailure(prepared)) {
    this.applySubmissionIssue(prepared.failure);
    return;
  }

  const outcome = await this.node.actions.submit(prepared.success);
  this.applyExpectedSubmissionOutcome(outcome);
}
```

The two application methods project preparation issues and the closed action outcome through the form engine's mutation boundary. Cancellation and unexpected failures retain Frond handling; they do not become ordinary validation issues.

**Do not**

```ts
actions: {
  setQuantity: Frond.Driver.Action((ctx, value: string) =>
    ctx.node.form.$('quantity').onChange(value)
  ),
  clearErrors: Frond.Driver.Action(ctx => ctx.node.form.clear()),
},
```

## Domain submit command

Expose a domain-named callback that retains its receiver, because renderers pass callbacks without preserving a prototype method's receiver.

Configure the form's success handler to return `#submitPrepared()`; the public callback alone does not connect that handler.

**Do**

```ts
readonly confirmOrder = (): Promise<void> =>
  this.submit().then(() => undefined);
```

**Do not**

```ts
confirmOrder(): Promise<void> {
  return this.submit().then(() => undefined);
}

// Passing this method directly loses its form receiver.
const onPress = form.confirmOrder;
```

An explicitly bound method also works. Avoid generic aliases such as `submitCurrent`. For browser submission, prevent default and use the same promise-preserving bridge rather than a raw library handler that discards completion.

## Semantic multi-field transition

Add a form method when it owns one transition across fields, because a direct field binding cannot express reconciliation of dependent choices.

**Do**

```ts
setCategoryAndReconcileSort(category: string): void {
  this.$('category').onChange(category);

  if (!this.availableSortOrders.includes(this.$('sortOrder').value)) {
    this.$('sortOrder').onChange(this.preferredSortOrder);
  }
}
```

**Do not**

```ts
setCategory(value: string): void {
  this.$('category').onChange(value);
}

blurCategory(): void {
  this.$('category').onBlur();
}
```

## Observable derivations

Keep `mobx-react-form` subclasses in annotation mode, because its base already initializes annotation-based observation.

**Do**

```ts
class BeneficiaryForm extends Form {
  constructor(readonly node: BeneficiaryWorkflow) {
    super();
    makeObservable(this, {canSubmit: computed});
  }

  get canSubmit(): boolean {
    return this.isValid && !this.submitting;
  }

  readonly maximumFor = computedFn((listId: string) =>
    this.node.deps.limits.result.find(limit => limit.listId === listId)?.maximum
  );
}
```

This optional maximum has one meaning: no limit is configured for that list. Use a closed domain union instead when missing input, unavailable policy, and unsupported choices require different behavior.

**Do not**

```ts
class BeneficiaryForm extends Form {
  @computed
  get canSubmit(): boolean {
    return this.isValid && !this.submitting;
  }
}
```

Keep `computedFn` argument count consistent. A plain observable derivation needs an adjacent reason explaining why observation or memoization is inappropriate; do not add a manual cache. `canSubmit` controls presentation and does not replace preparation or action admission.

## Shared validation adapter

Consume the repo's shared schema-to-form adapter and plugin policy, because domain forms do not own a second validation mechanism.

**Do**

```ts
import {formPlugins} from '@app/forms';

plugins() {
  return formPlugins;
}
```

If the base invokes `plugins()` during `super()`, this method reads only shared configuration, not the owner that is assigned afterward.

**Do not**

```ts
plugins() {
  return {vjf: {class: VJF}};
}
```

The shared infrastructure owns the documented VJF factory and its `[valid, message]` contract. Domain forms do not copy adapters, inspect schema ASTs, reject annotations, or introduce another validation-policy language.
