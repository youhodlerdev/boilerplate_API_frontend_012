# Environment and hosts

## Contents

- Environment capture and decoding
- Pre-graph configuration
- Host assessment
- Private platform leaves
- Transport ownership
- Degraded integration actions
- Capability classification
- React-born host bridges
- Host activation bridges
- React read groups
- User activation
- Async and Effect mode
- Persistence ownership
- State survival
- Headless replacement

## Environment capture and decoding

Decode one coherent public environment family at its leaf with the repo's schema library; consumers need typed configuration rather than ambient inputs.

The leaf owns capture, required fields, optional fields, defaults, normalization, and decoding. Its graph owner returns the decoded contract without repeating those decisions.

**Do**

```ts
import {Result, Schema} from 'effect';
import {HttpUrlSchema} from './environment-contract';

const EnvironmentSchema = Schema.Struct({
  apiBaseUrl: HttpUrlSchema,
});

export function readEnvironment() {
  return Result.getOrThrow(
    Schema.decodeUnknownResult(EnvironmentSchema)({
      apiBaseUrl: process.env.APP_PUBLIC_API_BASE_URL,
    }),
  );
}
```

Effect Schema is one choice among several; use the repo's schema library. `HttpUrlSchema` represents the owner's existing HTTP(S) URL contract.

**Do not**

```ts
export const readApiUrl = () =>
  process.env.APP_PUBLIC_API_BASE_URL;

export const readReportingToken = () =>
  process.env.APP_PUBLIC_REPORTING_TOKEN;
```

One function or Node per raw variable leaves decoding and defaults scattered across consumers.

Require explicit configuration for required endpoints. A hardcoded development endpoint is not a valid production fallback.

Keep optional-provider configuration provider-named and minimal. Missing or incomplete configuration follows that provider's disabled contract. Do not invent a universal telemetry configuration object or extra enable flags without a policy that requires them.

Public application environment does not contain Session credentials. Session and secure storage own those values.

## Pre-graph configuration

When reporting needs configuration before the graph exists, reuse the environment owner's capture and decoder once; two reads can produce two application configurations.

Provide the same decoded value to the graph owner through the installed runtime's supported production override. Bootstrap does not define another environment type, decoder, default policy, or independent reread.

Keep this named exception within the environment and composition ownership boundaries. It does not authorize ambient reads in ordinary consumers.

## Host assessment

Separate injected configuration from observed host facts; deployment configuration and platform viability have different failure boundaries.

A host-assessment owner may combine its declared environment dependency with an immutable host-context snapshot. Its private leaf captures the browser or native facts; the owner evaluates the application's declared universal requirements.

Possible requirements include expected origin, secure context, embedding constraints, and primitives required by the whole application. Keep the actual policy explicit rather than copying another application's HTTPS or development exceptions.

Reject readiness when a required universal condition fails. Keep feature-specific availability, such as clipboard, notification permission, or a vendor provider, with the capability owner that uses it.

Do not accumulate unrelated feature capabilities in a universal host-result bag.

## Private platform leaves

Keep the exact ambient or vendor touch in a private leaf module; the Frond owner controls graph timing and lifetime.

| Frond owner | Private leaf module |
| --- | --- |
| Args, key, dependencies, result, actions | Exact platform or vendor import |
| Acquisition and release timing | Raw capability construction or invocation |
| Runtime cancellation | Boundary failure translation |
| Observable state and domain coordination | Partial-construction cleanup |
| Domain-facing capability contract | Platform snapshot or owned capability handle |

The private leaf module contains no React, Frond graph dependencies, or domain workflow. An Effect integration may remain inside that boundary when it owns real interruption or cleanup behavior.

Use `leaf.ts` as the example name for the owner's private platform adapter;
retain an established equivalent filename in the repo. Use the unsuffixed file
for a universal implementation. When hosts differ, statically select
`leaf.web.ts` or `leaf.native.ts` through the repo's resolver and keep one
shared consumer contract. A declaration module may supply that contract when
needed.

The owner imports its private leaf; other owners consume the owner's public contract. Platform-specific handles and fields do not escape into graph args, keys, consumer props, or unrelated exports.

Express unsupported behavior through the shared contract or a typed failure. A default leaf that explicitly fails in an unsupported test host can expose a resolver gap; it is not a product fallback.

Fix platform selection instead of hiding a required dependency behind dynamic import. A pure helper that touches no outside capability does not need a leaf boundary.

## Transport ownership

Let the transport Service construct and expose the canonical typed client and transformer; copied procedure bags and generic query wrappers create a second transport contract.

Keep endpoint derivation with that constructor. When several protocol endpoints represent one configured backend, derive them from the same authority rather than accepting accidentally divergent hosts.

Keep close handles private and register finalizers as acquisition succeeds. If later construction fails, release capabilities already built. The private constructor owns cleanup before it returns a complete handle.

Resource drivers use the client's native cancellation option. Keep that contract intact rather than adding a parallel cancellation protocol.

A connection Service owns raw events, reconnect mechanics, and release. A consuming Resource owns domain folding and gap-recovery policy. The leaf does not decide to refresh unrelated data, navigate, or declare a domain workflow complete.

## Degraded integration actions

Allow degraded no-op success only for delivery-style integration actions such
as analytics or engagement delivery, with degradation visible in public state.
Authentication, payment, storage, transport, Session integrity, and other
business commands return or throw explicit unavailability. Validate input
before delegating to a degraded implementation.

## Capability classification

Choose ownership from the real capability's lifetime and policy:

| Capability shape | Owner |
| --- | --- |
| External API can exist independently of React | Leaf Service |
| Real host exists only inside mounted React | Sealed intent Node and composition-root bridge |
| Behavior matters only to one renderer | React-local interaction |
| Platform requires the originating event turn | Narrow renderer adapter or a suitable runtime-owned integration |

One feature can contain several owners. A notification subscription can be a leaf Service, an in-app notification request can be an intent Node, and its animation can remain renderer-local.

A vendor rendering a modal does not transfer its connection or Session workflow to React.

## React-born host bridges

Keep intent identity, admission, ordering, and acknowledgement policy in the sealed intent Node; the bridge executes an already decided host operation.

The bridge:

1. Reads the selected intent through ordinary graph demand.
2. Executes in a host effect keyed by intent identity.
3. Reports completion or failure for that identity.

Keep router objects, toaster instances, modal controllers, and React refs out of graph args and results. Do not introduce a host registry or bind/unbind protocol.

Acknowledge actual settlement when the host exposes it. If the host only dispatches synchronously, define acknowledgement at dispatch and do not invent a completion promise.

Repeated observation does not execute a settled intent again. Define pending-intent admission and ordering in the Node rather than relying on incidental effect timing.

Report expected host denial or cancellation as a typed outcome. Send unexpected defects through the reporting path once. The bridge does not choose another domain outcome after execution fails.

Keep access policy in the runtime and apply the router's guard or redirect before protected content renders. A navigation bridge is not an access-enforcement boundary.

A Surface owns screen content and its decoded contract. Its host owns placement, modality, focus, keyboard behavior, and dismissal.

## Host activation bridges

Translate navigation focus or app foregrounding into one explicit node refresh
or owning action through an application bridge. Name target node identities
statically. Dispatch only; keep freshness policy with the owning node.

Do not add mounted-resource discovery, a generic resource registry, or a
surface-wide "refresh everything" provider. Continuous Live demand remains
with its node rather than becoming host activation policy.

## React read groups

Read one independent node through `useNode`. Read independent sibling nodes in
one `useNodes` map so they suspend together. Keep sequential reads when later
args depend on an earlier result; group remaining independent siblings.
Import both hooks from `@frondruntime/react`.

Keep each `useNodes` key set fixed for its hook lifetime. If feature flags
change membership, branch into distinct keyed components, each with a fixed
map, instead of conditionally adding entries to one mounted map.

For which hook to use, read this skill's react-consumption reference. For
the action channel a host dispatches through, follow "Action failure channels"
in the `frond-node-mechanics` skill's actions reference.

## User activation

Preserve the originating event turn when the platform requires it; deferring execution through an effect can lose browser permission to open a picker or window.

Choose the boundary explicitly:

- Use a leaf when runtime ownership adds useful lifetime, policy, coordination, or vendor isolation.
- Use a narrow renderer adapter when the event-turn requirement is real and a graph owner adds no useful responsibility.
- Pass the selected file or immutable adapter outcome into a runtime action immediately.

Keep domain validation and later asynchronous work in the graph. The renderer adapter does not retain domain state after handing over its outcome.

Use native link activation for an ordinary external link when it satisfies the requirement. Such a link does not need an imperative host intent or a graph action merely to open its destination.

## Async and Effect mode

Keep simple I/O in async mode. Use Effect mode for genuine structured concurrency or difficult vendor lifetimes, such as supervised connections or callback, timeout, and cancellation races.

Being asynchronous or third-party does not justify escalation. Keep the selected mode inside the capability owner so Resources and React do not acquire a second concurrency contract.

Prefer an established integration when it matches the required lifetime. Do not rebuild cancellation, supervision, or plugin cleanup in application helpers when the owning runtime already supplies it.

## Persistence ownership

Give a key-value storage Service construction, the external string capability, platform failures, and cleanup. Keep credentials in a separate secure-storage capability.

Give each persisted domain owner:

- Its storage key and data classification.
- The repo's schema library decoder and accepted defaults.
- Persisted format version and supported migrations.
- Corruption and unsupported-future-version behavior.
- Scope, retention, and deletion rules.
- Its committed domain result.

Persist or delete successfully before publishing the next committed result; storage failure retains the exact prior committed result.

A stored format is the domain owner's contract. Do not cast unvalidated storage into that type or import generated backend types as its persistence schema.

Do not add a global persistence Node, migration registry, or generic stored-value holder before several real owners demonstrate one shared production policy.

## State survival

Distinguish retained runtime state from persisted facts; remaining in memory is not persistence.

| Event | Survival contract |
| --- | --- |
| React remount | Runtime state remains with the retained runtime |
| Runtime replacement | New graph reacquires persisted facts |
| Page or application reload | Only persisted facts survive |
| Sign-out | Preserve device-scoped preferences; remove account- and Session-scoped persisted data through their owners |
| Application upgrade | Accept or migrate data through the owner's versioned schema |
| Corrupt or unsupported future data | Apply the owner's explicit failure, reset, or recovery policy |

Every persisted fact needs one owner, schema, lifetime, migration policy, and deletion rule.

## Headless replacement

Replace declared graph dependencies through Frond spec overrides; production callbacks, test props, port Nodes, and fixture-aware domain branches are not replacement seams.

Use the real domain owners with controlled environment, host assessment, transport, storage, or vendor dependencies. Fixture values satisfy the same schemas and contracts as production values.

Test raw platform behavior inside its owning leaf boundary. Other tests replace the leaf's graph owner rather than importing its private implementation.

Drive and acknowledge intent Nodes without mounting their bridges. Reserve host-specific tests for execution and acknowledgement against the actual host contract.

Add a stable testing entrypoint when downstream owners need one. Keep failure controls and controlled completions within the tests that need them, rather than exposing scenario machinery through application composition.
