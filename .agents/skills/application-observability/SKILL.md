---
name: application-observability
description: Defines typed application analytics, provider mapping, identity transitions, navigation measurement, and operational error reporting. Applies to instrumentation, missing exception details, production error triage, release comparisons, and noise-filter proposals.
metadata:
  ui-vault-group: frontend
---

# Application observability

## Event contract

Keep one readonly typed event contract with each event's producer, trigger,
payload, and delivery intent. In a TypeScript application, use a discriminated
union for correlated variants rather than an open property bag. Trusted internal
events do not need a second runtime schema or encoded/decoded contract.

- Emit at the admitted or committed domain transition named by the contract.
  Distinguish a new admitted domain invocation from transport retries within it
  and analytics delivery retries. Preserve completion and cancellation
  distinctions; clicks, renders, and navigation intents do not substitute for
  completed work.
- Publish through a declared application capability. Producers do not import
  provider SDKs, raw data-layer factories, or another owner's ambient result.
- Construct explicit scalar payloads from accepted domain input. Exclude
  credentials, raw errors, full models, form objects, and generic state spreads.
- Convert numeric analytics fields once at the producer without display
  rounding; keep identifiers as strings. Do not route conversion through money
  formatting or introduce a decimal library for instrumentation.
- Keep account and current-screen context with their owning identity and
  navigation channels rather than copying them into every business event.
- Update the contract, event definition, and producer together. Map renames
  explicitly, preserve retained coverage, and remove superseded emitters and
  subscribers. A dormant event definition does not justify inventing a producer.

## Provider boundary

Subscribe through the declared event capability and register cleanup with the
application lifecycle. Install consumers before owners that can publish startup
identity events, so initial identity is observable.

Map provider payloads explicitly. Branch exhaustively when event variants need
different behavior; avoid per-event branches with identical bodies or another
event-name catalog inside provider tests. Keep any provider predicate beside
its mapping rather than adding destination flags to producers.

Application work completes independently of provider acknowledgements. For
best-effort delivery, contain publication rejection at the dispatcher and
external-call failures at the provider; these intentionally discarded failures
do not trigger secondary reporting. Consumer setup and domain failures retain
their normal failure owners.

Use the existing provider client. Keep error reporting, support readiness,
consent, persistence, and SDK-generated event policy with their existing owners.
Add a queue, analytics delivery retry, replay, flush, or delivery promise only
for a stated delivery requirement; best-effort analytics does not imply lossless
delivery.

## Identity and navigation

The session owner publishes confirmed identity and anonymous transitions.
Providers translate those facts using installed SDK semantics; inspect existing
SDK identity before reset when redundant reset would replace anonymous identity.
Keep that inspection in the provider, without a mirrored session state machine.
Sign-out workflow signaling remains separate from analytics.

Measure completed router state at one application host boundary after session
readiness. Preserve the existing navigation measurement contract. When none is
established, default to initial pathname and subsequent pathname changes;
query/hash-only changes and local overlays emit nothing under that default. A
local overlay changes disclosure state without a router transition; a routed
overlay is a router destination and counts when its pathname changes. User and
repository instructions override this named measurement default. Avoid
per-Surface observers or new cross-remount exactly-once guarantees.

Keep server-owned success events on the server. A frontend attempt or confirmed
session identity does not establish that server-owned work completed.

## Operational diagnostics

Treat capture admission and network delivery as separate outcomes.

Initialize reporting where startup failures are visible and share that provider
with application reporting. Keep vendor mapping at the provider boundary.

Report a real failure at its owning boundary with its native error, stack, and
cause chain. Preserve typed failure and cancellation semantics. Use runtime
node/operation metadata and a supplied fingerprint when available, rather than
discarding them in a generic wrapper. Expected cancellation policy does not
hide unrelated failures or broken recovery.

Keep grouping fingerprints stable by classification, excluding arbitrary
messages, user/session IDs, and builds. A generic issue headline does not prove
capture lost the underlying message.

For production sweeps, missing details, release comparisons, or noise proposals,
read [references/error-triage.md](references/error-triage.md).

## Verification

Prove the owning event trigger, scalar payload, retry/cancellation meaning, and
delivery independence. Check provider mappings, identity transitions, and
ordinary cleanup where changed. Assert stored diagnostic fields and sensitive
data boundaries when capture changes.

Separate local publication, provider projection, actual navigation, and vendor
ingestion evidence. A mocked SDK call does not establish serialization, remote
delivery, or a deployed fix.

## References

- For reporter startup, failure ownership, native error capture, and grouping, read [references/observability.md](references/observability.md).
- For event contracts, producer timing, scalar payloads, catalog migrations, provider mapping, identity, and navigation measurement, read [references/analytics.md](references/analytics.md).
