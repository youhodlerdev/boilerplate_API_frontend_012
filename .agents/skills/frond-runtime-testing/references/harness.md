# Harness ownership and lifetime

## Contents

- Case admission
- Clock control
- Explicit harness lifetime
- Harness reads and synchronization
- Dependency replacement
- Leaf capability evidence
- Pure behavior
- Headless graph slices
- React host boundaries
- Testing support

## Case admission

Select a case for a consequential defect in an owned contract; a descriptor option, public method, or new file does not create a test obligation.

| Owner | Useful evidence | Evidence belonging elsewhere |
| --- | --- | --- |
| Resource | Endpoint/input selection, field projection, accepted query/result commit, retained state | Transport decoding and unchanged dependency failures |
| Service leaf | Capability construction, decoding, translated failures, actual release | Vendor behavior the leaf merely forwards |
| Workflow Node | Prepared input consumption, admission consequences, ordered effects, reconciliation | Field validation and generic Frond scheduling |
| Facade | Observable projection or coordination over real graph inputs | Copied dependency results without added policy |
| Form | Preparation, draft independence, feedback, submit connection | Complete transport and workflow matrices |

Add a negative case when the owner translates a failure, catches it, retries, falls back, changes committed state, coordinates partial success, or declares an additional cancellation or cleanup consequence.

**Do:** Test that an Orders Resource converts a declared not-found outcome into domain absence when it owns that conversion.

**Do not:** Repeat every transport failure against a Resource that lets Frond propagate those failures unchanged.

A simple Resource can have complete useful evidence with one projection case and one owned retention case. Coverage percentage and method count do not establish completeness.

## Clock control

Use `syncClock: {now: () => ms}` for Frond clock reads, including validity and
staleness. Changing `ms` does not advance timers or complete held operations;
use deferred gates for ordering. Fake timers apply only when the tested owner
itself uses timers.

## Explicit harness lifetime

Create one fresh harness per isolated test and await teardown in a failure-safe lifetime; an assertion failure skips cleanup placed only at the end of the success path.

Use the repo's test runner and its native bindings. The following example assumes its `test` and `expect` bindings are available.

The example `createBalanceTransportOverride` is the transport package's
`./testing` export supplying the fixed balance response
`[{id: 'usd', available: '42.5'}]`. Implement it as in
[Generated transport boundary](transport-scenarios.md#generated-transport-boundary), preserving the
generated client and canonical transformer rather than handwriting methods.

**Do:**

```ts
import * as Frond from '@frondruntime/core';
import {createFrondTestHarness} from '@frondruntime/core/testing';
import {BalancesResource} from '@app/balances';
import {createBalanceTransportOverride} from '@app/transport/testing';

test('reads the balance snapshot', async () => {
  const harness = createFrondTestHarness({
    specOverrides: [createBalanceTransportOverride()],
  });

  try {
    const balances = await harness.startNode(
      BalancesResource,
      Frond.Args.none,
    );
    expect(
      balances.result.map(balance => balance.available.toString()),
    ).toEqual(['42.5']);
  } finally {
    await harness.teardown();
  }
});
```

Use a suite-local teardown hook instead of `finally` when it visibly awaits
that test's harness and runs after failed assertions.

**Do not:** Share a mutable harness between isolated tests, let a transport
controller own its lifetime, or hide overrides and cleanup in helper-registered
runner hooks.

Keep harness construction and teardown visible to the suite. Check installed Frond package source before using a scoped lifetime API; a proposed API is not evidence that the installed harness supports it.

## Harness reads and synchronization

Pick the read by the shape the assertion needs, because harness and handle
reads with similar names return different values.

| Call | Returns |
| --- | --- |
| `harness.startNode(Spec, args)` | The ready node, for the common ready path |
| `harness.node(Spec, args)` | A handle, for `read()`, `ensureReady()`, `refresh()`, and failure phases |
| `harness.readReady(handle)` | The full Ready read; take the node from `.node` |
| `handle.readReady()` | The node when Ready; rethrows the read's `error` on Error; throws `FrondNodeNotReady` for Unwired, Idle, or Pending |
| `harness.readError(handle)` | The tagged `Error` read with `kind` and the raw `error` |

`harness.readError` does not project the failure. Pass its `error` to
`Frond.Diagnostics.projectError` when the assertion concerns the projected
report.

Synchronize on the operation the claim is about, because a wait that passes on
unrelated quiescence proves nothing about the intended call:

- Gate the driver with `createDeferredDriver()`, await the gate's
  `waitForCall`, then settle exactly that call with `resolveNext` or
  `rejectNext`.
- Use `waitForEvent` or `waitForNodeRead` for a promised transition.
- `waitForIdle` proves that no node is running or pending now, not that no
  further work will arrive.
- Frond 0.5: `waitForIdle` polls snapshots only.
- Frond 0.6: `waitForIdle` also drains graph jobs that unawaited calls have
  posted before it reads a snapshot.

In an admitted React test, mount and dispatch inside async `act`. A `readySpec`
replacement still boots through runtime readiness, which completes after the
render, so assert Pending by holding acquire with a deferred driver and resolve
it in a later `act`.

## Dependency replacement

Replace declared dependencies through `specOverrides` while keeping the owner under test real; replacing that owner removes the behavior the test claims to prove.

Choose the smallest replacement that preserves the required interaction:

1. Use the dependency's `./testing` export when it supplies the required behavior.
2. Use `readySpec` when only a fixed ready result matters.
3. Use a local controlled replacement for a package-local interaction.
4. Promote repeated control into the dependency's `./testing` export when downstream consumers need that stable contract.

Preserve dependency behavior and graph edges when the claim depends on their interaction. A fixed ready result is insufficient for a test of coordination that requires the real dependency's updates.

**Do:** Replace the transport Service and start the real Orders Resource.

**Do not:** Module-mock the Resource's graph dependency, add a production setter for its result, or replace the Resource with the expected result.

Mock raw vendor or platform modules only in the owning leaf's suite. Downstream suites replace that leaf through its declared spec.

## Leaf capability evidence

Exercise the raw leaf directly when the claim concerns its boundary translation; run the real Service in the harness when the claim concerns when runtime cleanup releases its capability.

Select only boundary behavior the leaf creates:

| Leaf policy | Consequential evidence |
| --- | --- |
| External decoding | Invalid external data is rejected at the owning ingress |
| Failure translation | A raw rejection becomes the declared typed failure |
| Caller cancellation | Cancellation retains its declared disposition |
| Owned deadline | The deadline produces the owner's timeout outcome |
| Partial acquisition | Failure releases capabilities already acquired |
| Capability replacement | An old operation cannot release the current capability |

Keep raw platform objects behind the closed capability contract.

**Do:** Acquire the real capability, exercise its actual release path, and assert that its listener or connection no longer affects consumers.

**Do not:** Assert only that a mocked finalizer was called, or recreate a vendor's generic storage operation matrix.

## Pure behavior

Use an owner-local pure test when deterministic behavior has a contract independent of the Node or Surface using it; a runtime harness adds no evidence to a calculation with no runtime dependency.

Eligible behavior includes normalization, domain calculations, exhaustive domain transitions, meaningful serialization branches, failure-to-disposition mappings, and key normalization where collisions matter.

Use the repo's schema library and exhaustive matcher. Derive expected values independently from the implementation.

**Do:** Test a normalization boundary with an input and expected canonical value derived from the requirement.

**Do not:** Test TypeScript types at runtime, copy declarative catalogs into expectations, or extract a one-line forwarding helper solely to give it a suite.

Eligibility does not require a separate pure suite when the owning Node's existing cases already prove the complete behavior.

## Headless graph slices

Add a headless graph slice only for an application-owned interaction that lower owner suites cannot prove; the presence of several Nodes alone does not establish a composition contract.

Use the smallest real slice of canonical application construction and replace its outside-world capabilities. Keep Resources, Services, Facades, workflow Nodes, and forms real along the claimed path.

Useful composition claims include a completed workflow reaching its registered navigation-intent owner, reconciliation across owners, or a typed application signal reaching its registered sink.

**Do:** Prove that accepted Order submission reaches the application's declared refresh owners and navigation-intent owner.

**Do not:** Boot the complete graph to recheck one Resource's acquire result or maintain an expected catalog of tags and dependency edges.

Repeat only the path needed to establish composition. Leave package failure matrices with their primary owners.

## React host boundaries

Keep Node behavior headless and use React tests for consequential contracts owned by actual components or hosts; mounting a probe only to expose runtime state adds a renderer without adding evidence.

Eligible host contracts include parameter or action handoff, access decisions, observation, Suspense/error recovery, host execution, subscriptions, and cleanup. Lifecycle is one eligible contract, not a prerequisite.

**Do:** Execute the real host to prove that a route parameter reaches its intended owner or that retry invokes the correct action.

**Do not:** Render a probe component to read a Resource result available through `harness.startNode`.

Prove a Node's state once, at its own layer. Do not assert the same state again through `useNode`, rendered text, and DOM in one suite: the Frond React integration is upstream's contract, and the assembled product path needs one end-to-end proof, not a copy per layer.

Parameter delivery does not prove parsing unless the test executes the real parsing owner. Browser focus and assembled navigation still require evidence in their actual host.

Import `TestFrondProvider` from `@frondruntime/react/testing` and give it a
`runtime`, a `harness`, or construction-time `options`; it takes no top-level
`specOverrides` prop. The provider owns and tears down a harness only when it
received neither a runtime nor a harness, and it reads `options` once, so key
the provider to get a new owned harness. Tear down a harness you supplied
yourself.

## Testing support

Expose a `./testing` entrypoint when downstream consumers need nontrivial control, recorded interactions, deterministic completion, subscriptions, or reusable fixtures; a static ready result does not justify package ceremony.

Keep consumer-specific assertions in consumer suites. Production modules do not import testing entrypoints.

**Do:** Test support directly when its nontrivial recording or completion logic could conceal a defect that consumer suites would miss.

**Do not:** Add import-only suites for testing exports or dedicated tests for trivial fixtures and ready-result wrappers.
