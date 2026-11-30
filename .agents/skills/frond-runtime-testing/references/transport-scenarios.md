# Transport scenarios and form boundaries

## Contents

- Generated transport boundary
- Headless controllers and fixed browser profiles
- Fixture contracts
- Private profile selection
- Transport-owned evidence
- Form preparation and workflow execution
- Submit connection
- Acceptance, retry, and cancellation

## Generated transport boundary

Replace the outside-world transport Service through a declared spec override while preserving the generated client capability; downstream Resources and workflow Nodes should exercise their production call shape.

For tRPC, derive procedure identity, operation kind, input, and output from the generated router contract. Keep test control generic over that contract instead of adding a handwritten mock method for each endpoint.

tRPC is one transport choice among several; apply the same ownership boundary to the repo's transport.

**Do:** Configure a typed procedure outcome at the transport boundary and let the real Resource call its normal generated client.

**Do not:** Handwrite batching URLs, query encoding, response envelopes, or Resource-specific transport interfaces.

Browser request interception is unsuitable for this application-runtime claim because it couples the fixture to the current wire mechanism rather than the declared capability.

## Headless controllers and fixed browser profiles

Use different control surfaces for headless tests and fixed browser profiles; deterministic operation control is useful inside a test process but creates unnecessary machinery in application composition.

| Concern | Headless package or graph test | Fixed browser profile |
| --- | --- | --- |
| Completion | Test controls resolution or rejection | Finite typed outcomes |
| Interaction evidence | Procedure, input, signal, outcome, failure, cancellation where relevant | Visible assembled application result |
| Export to composition | Declared spec override used by the harness | Direct fixed overrides |
| Mutable control | Local to the owning test | No controller, deferred handles, or mutable scenario registry |
| Cross-process access | Unnecessary | No runner control API or browser-global handle |

Construct fixed overrides directly; exporting only an override does not justify creating a headless controller behind it.

The factory names below represent test-owned exports supplied by the transport package.

**Do:**

```ts
import {createE2eTransportOverride} from '@app/transport/testing';

export const browserOverrides = [
  createE2eTransportOverride(),
];
```

The factory constructs fixed outcomes without retaining headless control machinery.

**Do not:**

```ts
import {createTransportStub} from '@app/transport/testing';

const transport = createTransportStub();

export const browserOverrides = [
  transport.override,
];
```

Do not pass a controller across processes or record calls for browser assertions. Exact input and sequencing evidence belongs to package owners.

## Fixture contracts

Validate fixture operations and outcomes at their test boundary; generated types and runtime decoding establish different guarantees.

For each procedure exercised by a fixed profile:

1. Derive its input, output, identity, and operation kind from the generated contract.
2. Use the repo's schema library for runtime input and output decoding.
3. Check declared fixture values against the generated types with TypeScript `satisfies`.
4. Decode operation input before selecting its outcome.
5. Decode fixed outcomes when the profile declares them.
6. Preserve the canonical transformer and its transformed runtime values.

Prefer backend-exported runtime schemas. Classify a narrow consumer-owned schema as a contract mirror when no backend schema is available.

**Do:** Keep a finite table containing only procedures and outcomes required by the selected journey.

**Do not:** Grow a second router through path-condition ladders, unused procedure fixtures, or simulated backend business rules.

A `satisfies` check proves compile-time compatibility. Local runtime decoding proves the fixture and operation shape. Neither establishes backend business behavior.

## Private profile selection

Select fixture construction through the private test build while keeping the normal application root; public fixture switches make production behavior depend on test selection.

Production construction uses the real transport. Test construction installs outside-world overrides before the runtime starts.

**Do:** Load a finite static profile in an isolated browser context, giving that context its own runtime and fixture incarnation.

**Do not:** Add an alternate application root, product query parameter, public environment switch, browser global, loopback control server, or runner-managed scenario registry.

Add another finite profile only for a concrete visible journey. Do not retain empty profiles or unused deferred-operation machinery as future scaffolding.

Keep testing imports and fixture markers out of production output. A browser profile using the normal root still does not establish fixture-free production startup.

## Transport-owned evidence

Keep transport construction and wire-boundary policy with the real transport owner; downstream cases should not duplicate these mechanics.

Select evidence for the transport's canonical transformer, URL handoff, authorization binding, owned cancellation behavior, failure translation, and actual release where those contracts exist.

**Do:** Prove an authorization capability is supplied to the generated client at its owning boundary.

**Do not:** Freeze a private batching URL or reproduce authorization setup assertions in every Resource suite.

Use a raw platform module mock only inside the owning leaf suite. Resources and workflow Nodes replace that Service through specs.

## Form preparation and workflow execution

Obtain the real node-owned form through the harness and separate editable mechanics from workflow execution; preparing input through form fields in every workflow test repeats a different owner's contract.

| Claim | Primary suite |
| --- | --- |
| Defaults and meaningful args-derived defaults | Form |
| Field edits, blur, dirty/touched state when consequential | Form |
| Validation, normalization, stage-specific preparation | Form |
| Immutable prepared input and later draft independence | Form |
| Expected issue-to-feedback mapping and local reset | Form |
| Exact prepared input reaching the action and real promise settlement | One form submit-connection case |
| Admission, dependency input, ordering, commits, retry identity | Workflow Node |
| Owned cancellation, uncertain acceptance, reconciliation | Workflow Node |
| Visible submission, recovery, navigation or dismissal | Browser journey |

Construct workflow input from prepared fixtures. Do not mutate form fields merely to obtain an input for an action test.

**Do:** Prepare an Order submission in the form suite, edit the draft afterward, and assert that the captured submission retains its original normalized values.

**Do not:** Repeat that draft-independence proof through the transport, React, and browser layers.

When dirty state affects behavior, distinguish pristine-valid, dirty-valid, and dirty-invalid states. Dirty does not imply valid or submittable.

Assert preparation's declared success or typed failure explicitly; `undefined`, `null`, and booleans are not substitutes for the preparation contract.

For staged forms, test that unrelated fields do not block the current command and that invalid required-stage input cannot reach its action.

## Submit connection

Prove one real connection from the domain-named form command to its owner action; a callback count alone does not show that the caller receives the action's settlement.

Hold the action through its declared dependency boundary, invoke the real form command, and verify the exact prepared input. Keep the command pending until the action settles, then assert the resulting caller outcome.

**Do:** Use one case to establish input delivery and promise settlement, leaving expected feedback mappings in form cases and action outcomes in workflow cases.

**Do not:** Replace the owner action with an immediately resolved fake and claim that the real submit connection or workflow has been proved.

Do not construct a fake form owner or add a production constructor option, setter, or testing action.

## Acceptance, retry, and cancellation

Select workflow cases for policy the Node owns; these scenarios are not a mandatory matrix for every workflow.

- Hold the first action before attempting a duplicate, because admission evidence requires overlapping work.
- Assert the domain consequence of admission, such as one remote mutation, rather than every scheduler mode.
- Preserve captured submission and request identity when retry promises to reuse them.
- Distinguish definite rejection, unknown remote acceptance, accepted mutation, and failed reconciliation.
- Keep acceptance knowledge after a post-acceptance defect, because a follow-up failure does not authorize repeating an accepted mutation.
- Exercise discard or Edit without outside I/O when it only clears graph-owned intent.
- Reject impossible subsequent transitions when accepted state declares them invalid.
- Add lifecycle evidence only for an additional capability or stale-operation consequence the application owns.

**Do:** Accept an Order mutation, fail its dependent refresh, and prove that the outcome still records acceptance and the next permitted operation targets reconciliation or rejects duplicate submission.

**Do not:** Treat refresh failure as mutation rejection, or interpret an aborted signal as proof that the remote system rejected the request.

A local staged result may return to an earlier presentation state only if acceptance knowledge and the caller's declared outcome remain correct. Keep generic Frond cancellation and finalizer invocation upstream.
