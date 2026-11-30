# Runtime lifecycle

## Contents

- Composition root
- Construction and startup failure
- Graph demand and React composition
- Owner boundaries
- Package ownership
- Explicit disposal
- Runtime replacement
- Browser and native lifetime
- Session replacement
- Sensitive-value lifetime
- Verification boundaries

## Composition root

Create one synchronous runtime outside React render. Keep construction options, dependency overrides, reporting sinks, channels, and devtools attachment with that composition root; these choices determine application construction and lifetime.

Expose only the application lifetime that consumers need:

```ts
import * as Frond from '@frondruntime/core';

type Application = Readonly<{
  runtime: Frond.Runtime.Runtime;
  dispose(): Promise<void>;
}>;
```

Use this shape when a host can meaningfully await disposal. A fixed tab-lifetime runtime does not need an application wrapper merely to expose a disposal method nobody uses.

Keep provider clients, global failure hooks, reporter connections, and individual flush operations private to their owner. Do not expose graph readiness promises as application lifetime state.

A separate runtime package earns its boundary through construction or lifetime policy. Re-exporting Frond, renaming its provider, or forwarding disposal does not establish ownership.

## Construction and startup failure

Perform only named prerequisites before graph construction; ordinary domain readiness belongs to graph demand.

The allowed prerequisites are:

- Platform initialization required before the runtime can exist.
- Reporting needed to observe runtime-construction or global failures.
- Host registration that must work without a runtime.

Keep each prerequisite idempotent and free of domain state. When reporting needs a pre-graph client, reuse that same client in its graph Service or reporting sink.

Use this construction order when pre-graph reporting is required:

1. Acquire the reporting capability and install global failure reporting.
2. Construct the runtime synchronously with its sinks, channels, and declared overrides.
3. Attach development tooling without making optional tooling an application prerequisite.
4. Return the application lifetime and render its consumers.

If construction fails, report through the already available reporting capability and release partially acquired ownership. Render startup failure without depending on a Frond provider or a graph owner that never became available.

Do not create a second vendor initializer, install/read registry, or capability lease to connect bootstrap with the graph. Use the installed runtime's supported production override mechanism.

For a fixed JavaScript-lifetime composition, cache startup rejection as well as
success. Retry and composition edits then require a full application reload,
not a second in-process startup path. A host that replaces runtimes in place
(HMR, tests, reset) follows the runtime coordination rule instead.

## Graph demand and React composition

Let consumers create ordinary graph demand; a separate boot graph duplicates dependency readiness.

| Consumer need | Demand owner |
| --- | --- |
| Screen data or workflow | The Surface's canonical node reads |
| A React-born capability | Its bridge's canonical intent-Node read |
| An explicit application-wide prerequisite | Canonical preload at the application root |
| Optional latency optimization | The rendered owner that genuinely needs the demand |

An analytics subscriber required before descendant producers is an ordinary preload prerequisite. It does not justify a startup taxonomy, an imperative readiness loop, or an `analyticsReady` promise.

Keep optional-provider disabled behavior inside that provider's acquire contract. A usable non-delivering result for expected configuration absence does not justify swallowing programming defects.

Mount one canonical `FrondProvider` around its consumers. Pair Suspense with an error boundary at the intended recovery scope. Add narrower boundaries when independently loading or failing content needs an independent recovery contract.

Let Frond supply pending, validity, and operation status. Keep readiness failures in the error boundary and caller-visible action feedback on the operation path; parallel loading flags and duplicate reporting create competing state.

Keep the application root's reporting connection private. A Surface or bridge does not configure the application's construction-failure reporter.

Host bridges execute and acknowledge host work. They do not construct, stop, or replace the runtime.

## Owner boundaries

Choose the descriptor by responsibility:

| Owner | Responsibility |
| --- | --- |
| Service | A durable external capability |
| Resource | Ready domain data, identity, and query/commit policy |
| Facade | Domain composition over declared graph dependencies |
| Node | Other application state or workflows |

A form-owning FlowNode is an application role implemented with `nodeSpec` until the installed release supplies a dedicated descriptor. It is neither an additional base class nor a Facade alias.

A sealed owner receives input through args and declared dependencies. A Resource calling a declared transport Service remains sealed; it does not acquire the transport's external boundary.

A leaf owns one coherent outside capability, including acquisition, cancellation, failure containment, partial-acquisition cleanup, and release. Keep independently owned capabilities in separate leaves.

Keep ready state or real capabilities in results and workflows on actions. Remove Nodes that only copy a dependency's result or forward its operations.

Keep render-local focus, hover, disclosure, and layout in React. A test observing one of those interactions does not turn it into application state.

Do not await another action on the same node. A queued inner action cannot run
until its awaiting caller settles. Extract shared work into a module function
that both actions call; keep staging with each action.

Driver contexts type `ctx.node` as the spec's `NodeBase`, without authored
subclass getters or fields. Share class/driver calculations through module
functions taking args, dependencies, or result. Put state the driver must
observe in the result.

## Package ownership

Keep the type carrier, class, and static spec together; scattering them across generic descriptor, driver, dependency, and action files obscures one owner's contract.

Group these concerns with the owner that controls them:

| Concern | Placement |
| --- | --- |
| Identity, args, dependencies, result, actions | Primary owner module |
| Owner-specific model or domain projection | Named supporting module beside the owner |
| Closed failures | Owner-specific failure module when needed |
| Private capability contract | Beside the Service or leaf |
| Platform implementation | One private leaf module family |
| Editable form | Supporting owner inside its FlowNode boundary |
| Tests and declared dependency replacements | Beside the policy they prove |

Use explicit ownership boundaries rather than prescribing a package suffix or manifest convention. One transport package may own raw and authenticated Services when they share one exclusive generated-client constructor and transformer boundary.

Import graph dependencies through their public entrypoints and declare the edges through Frond. Runtime owners do not depend on React, Surfaces, routes, hosts, or application composition.

Keep helpers local until several real owners need one stable pure contract. A shared domain-contract package owns schemas and types, without graph, transport, storage, Session, or React dependencies. The external-facing owner adapts generated contracts into it; a persisted owner does not import backend types for its stored format.

Export the owner and deliberate consumer contracts. Keep leaf modules, close handles, private drivers, and compatibility aliases private. Expose the canonical typed client when that client is the Service's intended capability.

## Explicit disposal

Make explicit disposal idempotent and let concurrent calls share one promise; teardown can be requested by more than one host owner.

Dispose in ownership order:

1. Detach development ownership.
2. Stop the runtime and let graph owners release their capabilities.
3. Flush and dispose pre-graph reporting.

Keep reporting available while the runtime stops so teardown failures can still reach its sink.

Continue cleanup after an individual step fails, then reject with the first failure. Do not maintain an application-level list of node disposers; Frond owns node release.

## Runtime replacement

When HMR, tests, or application reset replace a runtime in place, use installed runtime coordination and complete retirement before exposing the replacement.

The required order is:

1. Dispose the old application generation completely.
2. Construct the new prerequisites and runtime.
3. Render or return the new generation.

Some releases expose `Frond.createRuntimeCoordinator()`. Verify the installed API before using it; the factory name alone does not establish its replacement contract.

If the installed release has no supported coordinator, use a full host reload
for HMR or reset and a fresh disposed runtime per isolated test. If in-place
replacement is required, report the missing runtime capability before
implementing it; do not build an application-level coordinator as a fallback.

Do not add a custom generation counter, active-runtime service locator, overlapping generations, or renderer-effect replacement protocol. A fixed host-lifetime runtime needs no generation registry.

## Browser and native lifetime

Do not treat React unmount, StrictMode replay, or route changes as application teardown; the host can retain the runtime across all three.

Normal browser termination has no reliable awaitable asynchronous teardown boundary. Do not depend on `pagehide` or `beforeunload` to finish runtime disposal. Let the selected reporting SDK own supported beacon or unload delivery.

Add BFCache handling only when evidence identifies a retained-runtime defect. Native backgrounding does not terminate the runtime. Use a terminal adapter when the host exposes a real application-lifetime boundary that can usefully own cleanup.

## Session replacement

Keep raw transport independent of Session. Session may use raw transport; authenticated transport depends on Session. Protected Resources depend on authenticated transport directly or transitively, so graph edges encode authorization freshness.

Session owns mutable replacement as one supported atomic transition:

1. Block new authenticated acquisition.
2. Cancel and await the old authenticated subtree.
3. Commit the new Session.
4. Reopen authenticated demand.

Public eviction followed by a separate commit leaves an acquisition window and does not establish this contract. A sequence helper does not make separate operations atomic.

If the installed release lacks the required transition, report the capability gap before implementing replacement. Do not substitute credential-bearing args, authorization generations, timers, observers, renderer effects, or Surface-level eviction.

## Sensitive-value lifetime

Classify sensitive values at their owned ingress with the repo's protected-value abstraction. Expose a domain authorization capability rather than a raw credential or a general-purpose unwrap function.

Unwrap only at the final allowlisted external capability owner. React, ordinary sealed owners, analytics, errors, and diagnostics do not unwrap or serialize protected values.

The releasing owner wipes retained wrappers on replacement or teardown. A single use releases its wrapper through a guaranteed finalization path. Keep credentials in secure storage.

Wrapper invalidation proves a disclosure boundary; it does not establish JavaScript memory erasure.

## Verification boundaries

Trace construction, first demand, dependency resolution, external acquisition, and teardown through the real owners.

Use the repo's test runner and the Frond harness to prove the relevant lifetime contracts:

- Construction failure can be reported without a working graph.
- React remount retains the runtime.
- An explicit preload establishes its required prerequisite.
- Concurrent disposal performs teardown once.
- A cleanup failure does not skip later cleanup.
- Replacement retires the old generation before the new one becomes available.

Use host-boundary tests for bridge execution. Keep domain intent and acknowledgement behavior headless. The `frond-runtime-testing` skill owns harness design.
