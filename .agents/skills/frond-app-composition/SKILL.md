---
name: frond-app-composition
description: Composes Frond application runtimes, capability owners, and React host bridges. Applies to runtime roots, startup, session boundaries, platform leaves, React hook selection, and moving application workflows out of React.
metadata:
  ui-vault-group: frond
---

# Frond application composition

## Authority and scope

This skill owns application placement and lifetime. Graph structure,
descriptors, drivers, node lifecycle, React providers, hooks, and host bridges
are framework mechanics: the installed `@frondruntime/*` types and source own
them. The `frond-node-mechanics` skill owns how a Node uses the descriptor and
driver contract.

Verify APIs against installed `@frondruntime/*` source before changing them;
older examples can describe a different release. A rule labelled "Frond 0.5:" or "Frond 0.6:" differs between those releases; an unlabelled rule holds for both. Reduce isolated framework
defects to public-API reproductions for upstream instead of adding compatibility layers.

## Runtime root

- Create one synchronous runtime outside React render at the application
  composition root. Mount the canonical `FrondProvider` once around its consumers.
- Keep construction options, dependency overrides, reporting sinks, channels,
  and devtools attachment at that root. A runtime package needs construction or
  lifetime policy; re-exporting Frond does not create an owner.
- Let the composition-root factory accept Frond's construction-time
  `specOverrides`. Construct a fresh runtime through that factory for each test;
  keep a production singleton at the host bootstrap, outside the reusable root.
  Do not add injection options to domain owners or mutate a running singleton.
- Tie disposal to the host lifetime. When HMR, tests, or application reset replace
  a runtime in place, use installed runtime coordination and retire the old
  generation before exposing its replacement. A fixed tab-lifetime runtime
  needs no generation registry.
- A fixed-lifetime runtime caches startup failure as well as success; retry
  is a full reload, not a second in-process startup.
- Keep graph roots demand-driven. Use canonical reads or preload for an explicit
  prerequisite; do not build a boot graph, service locator, imperative readiness
  loop, or analytics-specific startup taxonomy.
- Before graph construction, allow required platform prerequisites, reporting
  needed to observe construction/global failures, and host registration that
  must work without a runtime. Keep each exception named, idempotent, and free
  of domain state. Reuse the same reporting client in its Service or sink.

## Choose the graph owner

| Owner | Application responsibility |
| --- | --- |
| Service | Durable external capability such as a generated client, storage, or vendor connection |
| Resource | Ready domain data, identity, and query/commit policy |
| Facade | Domain composition over declared graph dependencies |
| Node | Other application state or workflows |

Choose by responsibility rather than UI call site. A form-owning FlowNode uses
`nodeSpec` until an installed release supplies a dedicated descriptor; the role
does not introduce a new Frond base class.

- A sealed owner receives input through args and declared dependencies. A leaf
  owns one coherent outside capability, including acquisition and cleanup.
- Point edges directly to real owners. Remove port, proxy, controller, alias,
  and test-seam nodes that only forward another dependency.
- Keep ready state or real capabilities in results and workflows on actions.
  Do not copy dependency results during acquire to simulate a live projection;
  read dependencies through observable derivations.
- Split independently loading or failing data into independent Resources when
  consumers need independent boundaries. Name ownership by the domain capability
  rather than its current route parent.
- Keep each node's type carrier, class, and static spec together. Group private
  contracts and tests with that owner; release cross-package contracts deliberately.
- Do not await another action on the same node: it queues behind its caller.
  Extract the shared work into a module function both actions call.
- Keep state a driver observes in the result; driver contexts see the spec's
  base node, not subclass fields or getters.

## Environment, transport, and platform leaves

- Decode one coherent environment family at its leaf with the repo's schema
  library. Expose typed values rather than ambient reads or one node per variable.
  Required endpoints come from explicit configuration. Optional-provider absence
  follows that provider's disabled contract rather than a silent product fallback.
- The transport Service constructs the canonical typed client and transformer.
  Expose that client directly, preserving generated procedures and types. Copied
  method bags and generic query wrappers create a second transport contract.
  Keep raw and authenticated Services in one transport package when they share
  client construction; each Service still owns its distinct graph lifetime.
- Keep close handles private and register finalizers at acquisition. A partially
  failed acquisition releases capabilities already built. Resource drivers use
  the client's native cancellation option.
- Select platform leaves statically when hosts differ, with one shared consumer
  contract. Do not hide a required import behind dynamic loading for tests; fix
  platform selection. An unsupported default leaf may fail explicitly until
  tooling selects a real platform implementation; it is not a product fallback.
- Keep simple I/O in async mode. Use Effect mode for genuine structured
  concurrency or difficult vendor lifetimes, following upstream authoring rules.
  The mode stays inside the capability owner.
- Register cleanup with the owning lifetime instead of adding release flags,
  leases, or a second registry for behavior Frond already owns.
- Only delivery-style integration actions (analytics, engagement) may succeed
  as degraded no-ops. Business commands report unavailability. Validate input
  before delegating to a degraded implementation.

## Session and authorization

- Keep raw transport independent of Session. Session may use raw transport;
  authenticated transport depends on Session. Protected Resources depend on
  authenticated transport directly or transitively so graph edges encode freshness.
- Expose a closed authorized/unauthorized result with a protected authorization
  capability. Raw credentials do not travel through Resource args, route params,
  ordinary mutation inputs, or React props.
- Session owns mutable replacement: block new authenticated acquisition, cancel
  and await the old authenticated subtree, commit the new Session, then reopen
  demand. Use the installed runtime's supported atomic transition.
- A sequence helper or public eviction followed by a separate commit does not
  establish that atomic contract. If the installed release lacks it, report the
  capability gap before implementing replacement. Do not substitute generation
  args, timers, observers, renderer effects, or Surface-level stale-data eviction.
- Classify sensitive values at ingress with the repo's protected-value abstraction.
  Unwrap only at the final allowlisted external capability owner. React, ordinary
  sealed nodes, diagnostics, and analytics do not unwrap or serialize them.
- The releasing owner wipes retained wrappers on replacement or teardown; single
  uses release on guaranteed finalization paths. Keep credentials in secure
  storage. Wrapper invalidation does not establish JavaScript memory erasure.

## React boundary

- React reads graph state and dispatches typed intent. Transport, persistence,
  retry, invalidation, session synchronization, and multi-step async workflows
  belong to graph owners rather than effects or event-handler choreography.
- Keep focus, hover, disclosure, layout, and other render-local interaction in
  React. A test observing that interaction does not make it graph-owned.
- Read independent sibling nodes in one `useNodes` map with a fixed key set.
- Focus or foreground refresh goes through a dispatch-only bridge that names
  its target nodes; never a "refresh everything" registry.
- Read observable fields and getters in the smallest `observer` that renders
  them. A parent observer does not observe child reads, and a Frond hook does
  not replace MobX observation. Keep model references until that boundary.
- Let Frond supply pending, validity, and operation status. Keep readiness failure
  in the error boundary and caller-visible feedback on the operation path;
  do not surface one failure twice or store parallel loading flags.
- Pair Suspense with an error boundary at the intended recovery scope. Use the
  installed error-report/recovery projection rather than parsing error text.
- Keep route decoding at its route/Surface contract boundary. A Surface owns
  screen content; its host owns placement, modality, focus, keyboard, and dismissal.

## React-born host capabilities

A router or comparable capability available only inside React uses a sealed
intent Node and a composition-root bridge. The Node owns intent identity,
admission, ordering, and acknowledgement policy. The bridge executes the decided
intent and reports completion or failure.

- Execute in a host effect keyed by intent identity, outside render. Keep host
  objects out of graph args, results, and bind/unbind registries.
- Acknowledge real host settlement when available. If the API only dispatches
  synchronously, define acknowledgement at dispatch rather than inventing a
  completion promise. Repeated observation does not execute a settled intent again.
- Runtime policy decides route access. The router applies its guard or redirect
  before protected content renders; access enforcement does not wait for a bridge.

## Review trace

Trace construction, first demand, dependency resolution, external acquisition,
and teardown through the real owners. For a bridge, trace intent execution and
acknowledgement, including repeated observation and host failure.

## References

- For worked composition, dependency, capability, observation, Session, bridge, and storage examples, read [references/examples.md](references/examples.md).
- For startup, owner boundaries, disposal, runtime replacement, and Session lifetime, read [references/runtime-lifecycle.md](references/runtime-lifecycle.md).
- For environment decoding, platform leaves, degraded integrations, host and activation bridges, React read groups, user activation, and persistence ownership, read [references/environment-and-hosts.md](references/environment-and-hosts.md).
- For hook selection, notification breadth, arguments on mount, and action channels from React, read [references/react-consumption.md](references/react-consumption.md).
- For Session contracts, credential boundaries, authenticated transport lifetime, atomic replacement, and Surface access enforcement, read [references/session-and-access.md](references/session-and-access.md).
