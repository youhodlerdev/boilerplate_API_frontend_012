# Analytics

## Contents

- Event contract
- Producer ownership
- Attempt and completion boundaries
- Payload construction
- Catalog discipline
- Provider mapping
- Delivery and lifecycle
- Identity
- Navigation
- Verification

## Event contract

Keep one readonly typed event contract with correlated variants, because an open property bag permits a valid event name to carry another event's payload.

A domain event records an admitted attempt or committed fact. Navigation records completed router state. Identity records the session owner's confirmed account or anonymous transition.

Keep exceptions, runtime diagnostics, support, and consent on their existing channels.

Do:

```ts
type DomainEvent =
  | {
      readonly name: 'order_submit_attempt';
      readonly payload: {
        readonly orderId: string;
        readonly quantity: number;
      };
    }
  | {
      readonly name: 'beneficiaries_changed';
      readonly payload: {
        readonly previousCount: number;
        readonly currentCount: number;
      };
    };

type AnalyticsSignal =
  | {
      readonly type: 'domain';
      readonly payload: DomainEvent;
    }
  | {
      readonly type: 'navigation';
      readonly payload: {
        readonly name: 'page_view';
        readonly payload: {readonly pathname: string};
      };
    }
  | {
      readonly type: 'identity';
      readonly payload:
        | {
            readonly name: 'identify';
            readonly payload: {readonly accountId: string};
          }
        | {readonly name: 'anonymous'};
    };
```

Do not:

```ts
type AnalyticsSignal = {
  readonly type: string;
  readonly payload: {
    readonly name: string;
    readonly payload?: Readonly<Record<string, unknown>>;
  };
};
```

Trust internal typed producers. Do not introduce a second runtime schema, encoded/decoded contract, module augmentation, cloning, or runtime freezing around this channel.

## Producer ownership

Publish through a declared application capability. Keep provider SDKs, raw data-layer factories, and ambient access to another owner's result out of producers.

Publish inside the executing owner after its admission guards. Queuing an action, constructing deferred work, clicking a control, and rendering a Surface do not establish that an attempt began.

Build the event from the same accepted input used for the operation, because later form edits must not change the recorded attempt.

For example, inside an admitted action with an immutable prepared submission:

```ts
ctx.deps.analytics.result.publish({
  type: 'domain',
  payload: {
    name: 'order_submit_attempt',
    payload: {
      orderId: accepted.orderId,
      quantity: Number(accepted.quantity),
    },
  },
});
```

Keep server-owned success events on the server. A frontend request, successful transport call without the required domain confirmation, or confirmed session identity does not establish that server-owned work completed.

## Attempt and completion boundaries

Define the invocation counted by an attempt before adding its producer. Publish
once when that invocation reaches its admitted publication point. Distinguish
transport retries within that invocation from analytics delivery retries of an
already published event; neither creates another domain attempt. A user retry
counts as another attempt only when it starts a separate admitted invocation.

| Sequence | Attempt meaning |
| --- | --- |
| Required input fails admission | No attempt |
| Action is queued, then rejected by a later guard | No attempt |
| Admitted invocation reaches publication | One attempt |
| Transport retries within that invocation | No additional attempt |
| Failure or cancellation after publication | Attempt remains recorded |
| Separate invocation reaches publication again | Another attempt |
| Render or same-value assignment without a domain transition | No event |

Do not retract an attempt because later work failed. Keep cancellation before publication distinct from cancellation after publication.

If the contract intentionally measures a click, name and document that meaning. A copy-button event emitted before clipboard work cannot claim successful copying or sharing.

Keep attempt admission with the domain owner. Analytics does not need a parallel attempt state machine, cross-call deduplication, or attempt IDs without a separate requirement.

## Payload construction

Construct explicit scalar payloads from accepted domain input. Exclude credentials, addresses, raw errors, full models, form objects, Resource objects, and generic state spreads.

Convert numeric analytics fields once at the producer without display rounding. Keep identifiers as strings and preserve canonical domain codes. Consumers do not repeat validation or conversion.

Do:

```ts
const payload = {
  orderId: accepted.orderId,
  quantity: Number(accepted.quantity),
};
```

Do not:

```ts
const payload = {
  orderId: Number(accepted.orderId),
  quantity: Number(Number(accepted.quantity).toFixed(2)),
};
```

Domain validation remains at its existing ingress. Instrumentation does not authorize introducing a decimal library or routing values through display formatting.

Keep account and current-screen context with the owning identity and navigation channels. Copying them into every business event creates competing sources of truth.

Treat published facts as readonly. Build provider output objects without mutating the event.

## Catalog discipline

Record each event's name, producer, exact trigger, payload fields and types, exclusions, retry/cancellation meaning, and delivery intent.

Use the established naming convention. A provider preference alone does not justify renaming application events.

Update the contract, event definition, and producer together. An event definition describes behavior; it does not create that behavior.

For renames or reclassification, record an explicit old-to-new mapping and compare retained dimensions and triggers. Two events with similar names are not equivalent when one records before/after values and the other records only the selected value.

Remove superseded emitters and subscribers in the same migration, because leaving both active double-counts retained coverage.

Keep dormant definitions identifiable without inventing a producer. A retained declaration may describe no current workflow.

## Provider mapping

Subscribe through the declared event capability. Keep any provider predicate beside its mapping rather than adding destination flags to producers.

Branch exhaustively with the repo's exhaustive matcher only when variants need different behavior. Ordinary domain events that share one mapping do not need identical per-event branches or a second event-name registry.

For example, one provider may map a domain event directly to `capture(name, payload)`.

Project only declared fields. A downstream event mapping should not forward accumulated data-layer state, because fields from earlier events can remain present.

Preserve application field spelling at the producer boundary. Provider-specific output names and control operations belong in the provider mapping.

Keep automatic provider telemetry policy separate from application event selection. When the application owns navigation measurement, coordinate equivalent provider-generated pageviews to prevent duplicate counts.

Inspect final provider output after SDK transformations when those transformations can remove or restore fields. Capture arguments alone do not establish the serialized payload.

## Delivery and lifecycle

For best-effort delivery, return from publication without waiting for provider acknowledgements. Application work completes independently of analytics transport.

Contain rejected publication at the dispatcher and external-call failures at the provider. These intentionally discarded delivery failures do not trigger secondary reporting.

Keep consumer setup and domain failures outside that exception; they retain their normal failure owners.

Install consumers before owners that can publish startup identity. Register ordinary unsubscribe cleanup with the application lifecycle and keep consumers acquired for their intended runtime lifetime.

Subscription readiness does not establish ordering between independent publications. A non-retaining channel supplies no replay after consumer restart, and already selected callbacks may finish during ordinary disposal.

Do not add queues, retries, replay, draining, teardown flushing, active flags, or delivery promises merely because analytics can be lost. Add such mechanisms only for a stated delivery requirement.

Reuse existing provider clients and their persistence. Best-effort publication does not imply lossless delivery on tab close or guaranteed attribution through concurrent identity transitions.

## Identity

Let the session owner publish confirmed identity and anonymous transitions after its accepted state changes. Failed persistence or stale sign-out work does not establish a replacement identity.

Treat anonymous as a domain fact, not an unconditional request to replace the provider's anonymous identifier.

Use installed SDK semantics at the provider boundary. Inspect existing provider identity before reset when redundant reset would replace an already anonymous identity.

Keep that inspection local to the provider. Do not mirror the session with another account cache, revision counter, identity handshake, or capture gate.

Keep sign-out workflow signaling separate from analytics. Identity delivery failure does not change session state or block later events.

Send the declared account identifier rather than credentials or additional personal data.

## Navigation

Measure completed router state at one application host boundary after session readiness. A navigation intent does not prove the router reached its destination.

Preserve the existing measurement contract. When none is established, default to the initial pathname and subsequent pathname changes; user and repository instructions override this named default.

Treat an overlay controlled only by local disclosure state as local; treat an
overlay selected as a router destination as routed. Under the pathname default,
query/hash-only changes and local overlays emit nothing. Back, Forward, and
routed overlays count when the pathname changes.

A pathname observation does not claim that screen data loaded or the Surface became ready. Preserve the existing route privacy policy rather than enriching events from an ambient full URL.

Keep observation out of individual Surfaces. Do not add cross-remount exactly-once guarantees; a host remount may produce another initial observation.

## Verification

Select checks for changed behavior rather than copying the event catalog into another test registry.

- Use compiler fixtures for correlated names, discriminants, and payloads.
- Check the producer's exact admission or commit trigger.
- Check retry and cancellation meaning at the owner.
- Check explicit scalar payloads and excluded sensitive fields.
- Check changed provider predicates, projections, identity behavior, and cleanup.
- Prove provider failure does not alter the domain outcome.
- Inspect serialized provider fields when SDK transformation is relevant.

Use the repo's test runner and the real owning Node in a harness when runtime behavior is under test. Replace the declared analytics dependency in producer checks; replace the external SDK boundary in provider checks.

Report local publication, provider projection, actual navigation, downstream configuration, and provider ingestion as separate evidence. A mocked provider call does not establish remote delivery.
