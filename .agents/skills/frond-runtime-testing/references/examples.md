# Worked ownership examples

## Contents

- Read Node state headlessly
- Replace the outside-world boundary
- Admit composition evidence
- Replace an accepted query
- Prove admission and cancellation consequences
- Separate acceptance from reconciliation
- Prove the form submit connection
- Prove capability release

## Read Node state headlessly

Read the real Resource through the harness when the claim concerns its result; React adds no evidence when it only exposes that same state.

The snippets assume a fresh harness whose transport supplies `[{id: 'usd', available: '42.5'}]`. The amount is a decimal string, as on the wire, and the Resource revives it into the repo's decimal type, so the assertion compares its string form. Import test assertions from the repo's test runner and await harness teardown in the enclosing test.

**Do:**

```ts
import * as Frond from '@frondruntime/core';
import {BalancesResource} from '@app/balances';

const balances = await harness.startNode(
  BalancesResource,
  Frond.Args.none,
);

expect(
  balances.result.map(balance => balance.available.toString()),
).toEqual(['42.5']);
```

**Do not:**

```tsx
import * as Frond from '@frondruntime/core';
import {useNode} from '@frondruntime/react';
import {BalancesResource} from '@app/balances';

function Probe() {
  const balances = useNode(BalancesResource, Frond.Args.none);
  return <span>{balances.result.length}</span>;
}

render(<Probe />);
```

A test of the actual host's observation, parameter handoff, or recovery remains eligible. The probe above owns none of those contracts.

## Replace the outside-world boundary

Install construction-time overrides for application acceptance while keeping the claimed domain owners real; replacing a Resource makes its projection and commit behavior disappear from the journey.

The transport's testing export supplies a fixed direct override.

**Do:**

```ts
import * as Frond from '@frondruntime/core';
import {createE2eTransportOverride} from '@app/transport/testing';

const runtime = Frond.createRuntime({
  specOverrides: [createE2eTransportOverride()],
});
```

Supply the runtime through the normal application root. Keep Resources, workflow Nodes, forms, routes, and Surfaces real.

**Do not:**

```ts
import * as Frond from '@frondruntime/core';
import {readySpec} from '@frondruntime/core/testing';
import {BalancesResource} from '@app/balances';

const runtime = Frond.createRuntime({
  specOverrides: [
    {
      from: BalancesResource,
      to: readySpec(BalancesResource, []),
    },
  ],
});
```

A dependency replacement can be valid in a package test whose owner is above that dependency. It cannot establish the replaced Resource's behavior in application acceptance.

## Admit composition evidence

Use a headless graph slice for an application-owned interaction absent from lower suites; repeated package behavior does not become a composition contract merely because the runtime is larger.

**Do:** Start the smallest canonical slice connecting accepted Order submission, its declared Resource refreshes, and the application's navigation-intent owner. Replace the external transport and assert the accepted transition reaches those real owners.

**Do not:** Boot every application Node to assert that the Orders Resource returns its acquire result, or compare graph tags against a handwritten topology catalog.

The package suite owns exact workflow input and consequential failures. The graph slice repeats only enough of the success path to establish application wiring.

## Replace an accepted query

Hold query replacement before settlement and assert the accepted query and result together; checking only the final result misses premature query commits.

Assume the Resource promises stable identity and retention until a replacement succeeds.

**Do:**

1. Acquire the Resource with the accepted `open` selector and its corresponding rows.
2. Start replacement with the `closed` selector and hold the dependency request.
3. Read the same Resource identity while the request is pending.
4. Assert that the accepted selector remains `open` and its rows remain readable.
5. Complete the request with the `closed` rows.
6. Assert that the accepted selector and rows now both describe `closed`.

**Do not:** Resolve the replacement immediately and assert only the final rows. That case cannot distinguish an atomic accepted-query/result commit from a query committed before its response.

Add rejection or stale-completion evidence when the Resource declares those policies. Do not reproduce every transport failure against unchanged propagation.

Use installed harness event, read, or idle primitives and controlled dependency completion. Do not substitute sleeps or timer guesses.

## Prove admission and cancellation consequences

Test admission while work is pending and assert the promised domain consequence; a second action attempted after completion cannot reveal duplicate admission.

**Do:** Hold the first Order submission at the transport, attempt a second, and assert the workflow's declared caller outcome and one accepted remote mutation.

**Do not:** Call submit twice sequentially or assert only a private admission flag.

For cancellation, choose the application consequence rather than generic signal behavior.

| Owned contract | Consequential assertion | Insufficient assertion |
| --- | --- | --- |
| Latest query wins | A late obsolete response cannot replace the newer accepted result | The obsolete signal is aborted |
| Unknown remote acceptance | Cancellation preserves the declared unknown outcome | The promise rejects |
| Capability replacement | An old operation cannot release the replacement capability | A release callback ran |
| Ordered persistence | The accepted operation's values reach persistence in the required order | A scheduler mode has a particular name |

Add a separate cancellation case only when it establishes a distinct owned outcome.

## Separate acceptance from reconciliation

Keep remote acceptance distinct from dependent refresh; otherwise a refresh failure can cause a duplicate mutation on retry.

Assume the workflow accepts an Order and then refreshes the Orders and Balances Resources.

**Do:**

1. Complete the mutation with an accepted response.
2. Allow reconciliation to begin.
3. Fail the dependent refresh whose failure policy the workflow owns.
4. Assert that mutation acceptance remains recorded and the caller receives the declared accepted or partial outcome.
5. Invoke the next permitted recovery action.
6. Assert that it reconciles or rejects repetition according to the contract, without issuing another accepted mutation.

**Do not:** Return a generic submission failure after accepted mutation, clear acceptance knowledge, and retry the original remote mutation.

When the mutation response already supplies authoritative next state, assert the commit the workflow actually owns. Do not invent refresh requirements merely to make a longer integration test.

## Prove the form submit connection

Use the form suite to establish preparation, draft independence, feedback, and one connection to the action; use prepared fixtures for workflow execution cases.

**Do:** Obtain the real form from its real Node, prepare an Order submission, and change the editable draft. Verify that the prepared submission retains its captured values. In the submit-connection case, hold the real action through a dependency override and verify exact input delivery and caller settlement.

**Do not:** Recreate every workflow failure by editing fields and invoking the form command, or prove form validation by waiting for a transport rejection.

Test feedback mapping separately from failure translation: the form owns how an expected outcome becomes field or form feedback; the workflow Node owns how dependency behavior becomes that outcome.

A form cleanup case needs an observable additional capability or stale-operation consequence. Fresh construction and Frond finalizer invocation alone do not create one.

## Prove capability release

Exercise the real capability and its release path when cleanup is the claim; a mocked finalizer count can pass while the capability remains effective.

**Do:** Acquire a real subscription through the owning Service, establish that its input affects the consumer, exercise the declared release path, then prove that later input no longer affects that released capability.

**Do not:** Replace the release function with a counter and infer correct runtime cleanup from one invocation.

For partial acquisition, hold one acquired capability, fail the next acquisition, and assert that the first is actually released. Add release-order evidence only when the leaf declares an order that affects behavior.

Leave generic Frond lease, eviction, and teardown matrices upstream.
