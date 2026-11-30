# Package replacements

## Consumer exports and names

Add only replacements with an actual consumer. Import the package's `./testing`
entrypoint as a namespace, such as `Payments` from `@app/payments/testing`.

For a single-node package, use `ready`, `control`, `failed`, and `pending`.
For a multi-node package, suffix each name with the node class name minus its
`Node` or `Resource` suffix: `readyPayment`, `controlPayment`, `failedPayment`,
and `pendingPayment`. Fixed replacements (`ready`) and absent-result
replacements (`failed`, `pending`, which never produce a result) return
`{from, to}`; controllers return `{calls, override}`.

Export `ready` only beside a controller, failed, or pending export, or when
the package already has one. Otherwise consumers call `readySpec` directly;
a static ready result alone does not justify a `./testing` entrypoint.

## Fixed ready results

Default `ready` to the contract's scenario for that result, decoded through
the production schema, so invalid defaults fail during replacement construction.
Use production wire schemas for Resource payloads; do not add test-only schemas
or stricter `.strict()` behavior than production enforces. Pass a different
result only when the consumer's assertion depends on it.

Return `{from: PaymentNode, to: readySpec(PaymentNode, result)}`. Import
`readySpec` from `@frondruntime/core/testing`; it returns the replacement spec,
not the override entry. Keep `ready` fixed; it accepts no refresh callback.

## Action and refresh controllers

Sever dependencies with `readySpec`, then install the recording driver with
`mockSpec`, imported from `@frondruntime/core/testing`. For an async spec, use
`Driver.Async<SpecWithDriverSpec<typeof Ready>>` with `Driver` and the
`SpecWithDriverSpec` type imported from `@frondruntime/core`. The spec must
carry async mode; match the driver mode for an Effect spec.

When supplying an action map, record every declared action, including actions
no consumer currently calls. Build each recorder with `Driver.Action` and
acquire the initial result with `Driver.Acquire`.

Return each action's declared output using a fixture outcome. A recorder
without an injected handler succeeds without throwing; a void action returns
void rather than inventing an outcome.

Declare optional handlers manually in `testing.ts`, one per declared action,
with only the action input and declared output. Record input before invoking
the handler. A supplied handler may throw or replace the fixture outcome;
without it, retain that outcome. Do not expose driver context or result staging,
or derive handlers through a shared conditional type.

Order controller parameters as `result`, `refresh`, `actions`; omit unused
parameters and omit `result` for a void result.

Add refresh only when a consumer uses it: accept a result-producing callback,
record the attempt in `Driver.Refresh`, and stage the callback's value through
`ctx.setResult`. A throwing callback injects refresh failure. An action that
must commit new state needs a purpose-built controlled driver.

Place `{from: OriginalNode, to: mockSpec(Ready, {driver})}` in the controller's
`override`. A bare `mockSpec` call does not sever dependencies unless its input
spec already has severed dependencies or it receives a replacement resolver.

## Failed and pending results

Neither has a result, so do not construct it through `readySpec`. Call
`mockSpec` on the original with explicit type arguments, severed dependencies,
and an untyped async driver. Without the type arguments the driver fails on
declared actions; typing the driver as `SpecWithDriverSpec<typeof Original>`
fails on declared dependencies.

```ts
import * as Frond from '@frondruntime/core';
import {createDeferred, mockSpec} from '@frondruntime/core/testing';

export const failed = (error: unknown) => ({
  from: PaymentResource,
  to: mockSpec<typeof PaymentResource, Record<string, never>>(PaymentResource, {
    dependencies: () => ({}),
    driver: Frond.Driver.Async({
      acquire: Frond.Driver.Acquire(() => {
        throw error;
      }),
    }),
  }),
});

export const pending = () => {
  const held = createDeferred<never>();
  return {
    from: PaymentResource,
    to: mockSpec<typeof PaymentResource, Record<string, never>>(PaymentResource, {
      dependencies: () => ({}),
      driver: Frond.Driver.Async({acquire: Frond.Driver.Acquire(() => held.promise)}),
    }),
  };
};
```

This recipe is for async-mode specs; an Effect-mode pending acquire uses
`Effect.never` with a mode-matched driver. A held acquire still fails when the
runtime's acquire deadline elapses (15 seconds by default), so keep pending
assertions within it or set the harness option `driverTimeouts.acquire`.

## Projection facades sharing a leaf

For a facade that only projects a shared leaf, its package's ready replacement
overrides the leaf and retains the production facade and its projection.
Use the leaf as `from`, even when it lives in another package.

If several facades share that leaf, have each facade package export its section
of the leaf result as a plain value, compose the sections into one leaf result,
and pass one override. A consumer already overriding the leaf sets the
required sections there instead of adding another replacement. Duplicate
`from` entries fail with `SpecOverrideFailed`, reason `duplicate-original`.

Do not embed separately copied `readySpec` leaves beneath facade replacements:
the helpers retain tags, so distinct copies of one leaf collide during graph
planning. One shared leaf override requires no per-facade custom tag.

## Support boundaries

The package replacement convention is the admitted reusable support layer.
Do not add a shared harness helper or test-utils layer, or reshape existing
local setup solely for uniformity. Keep graph lifetime explicit in each suite.
