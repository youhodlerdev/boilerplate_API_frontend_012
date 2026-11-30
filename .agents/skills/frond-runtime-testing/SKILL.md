---
name: frond-runtime-testing
description: Verifies Frond application behavior with real graph owners and declared dependency overrides. Applies to Resource commits, workflow admission, cancellation, reconciliation, capability cleanup, and headless graph slices.
metadata:
  ui-vault-group: frond
---

# Frond runtime testing

## Scope and admission

This skill owns harness use, dependency overrides, and the application
behavior being verified. The installed `@frondruntime/*` types and source are
the authority for harness APIs. A rule labelled "Frond 0.5:" or "Frond 0.6:" differs between those releases; an unlabelled rule holds for both.
Use the repo's runner and its test discovery/configuration; do not copy another
application's runner imports, globals, commands, or formatter.

Before adding a case, identify the owned contract, plausible defect, and gap in
existing proof. A new file, method, descriptor option, or constructor does not
create a test obligation. Extend the smallest suite faithfully exercising that
contract; a second layer adds a distinct assembly or visible-recovery claim.

Do not repeat Frond's scheduler, topology, Hub, revision, generic cancellation,
lease, or adapter matrices. Keep isolated framework reproductions upstream.

## Real owner and dependency replacement

- Run the real Node, Resource, Service, or Facade on the canonical harness.
  Replace declared dependencies through `specOverrides`, not the owner under test.
  Do not add test flags, setters, factory options, or module-global injection
  points to domain owners. Application-root construction-time `specOverrides`
  remain the replacement seam for assembly tests.
- Use a dependency's `./testing` export when it supplies the required behavior.
  Use `readySpec` when a fixed result is sufficient. Use behavior-preserving
  overrides when dependency interaction matters rather than severing needed edges.
- Keep one fresh harness per isolated test and await teardown even after failed
  assertions. Use visible `try/finally` or a suite-local teardown hook that
  awaits that test's harness. Avoid helper-registered hooks that hide overrides
  or make a controller own the graph.
- Keep scenario control local until downstream consumers need the same stable
  replacement. A `./testing` export is optional, not a requirement for every node.
  Production modules do not import testing entrypoints.
- When a package replacement exists, use it without adding a shared harness or
  test-utils layer.
- Mock a vendor or platform module only inside the owning leaf's suite when the
  raw boundary requires it. Downstream graph tests replace the leaf through specs.

## Choose evidence by ownership

| Owner | Distinct application evidence |
| --- | --- |
| Resource | Meaningful endpoint/input, field projection, accepted query/result commit, retention or reconciliation policy |
| Service leaf | Owned decoding, transformer/client construction, failure translation, partial acquisition, actual capability release |
| Workflow Node | Immutable input consumption, admission consequences, ordered effects, cancellation consequences, commits and caller outcome |
| Facade | Observable domain projection or coordination over real graph inputs |
| Form | Preparation, draft independence, validation/feedback, one connection to the action promise |
| React host | Actual parameter/action handoff, access, observation, Suspense/error recovery, host execution or cleanup |

Keep node behavior headless. Do not mount a probe component merely to expose
state the harness can read. React tests remain appropriate for consequential
contracts owned by real components or hosts; they do not require a new lifecycle
policy to qualify.

## Deterministic transitions

- Hold operations with controlled completions and captured signals. Synchronize
  with installed harness event/read/idle primitives instead of sleeps, timer
  guesses, or unbounded polling.
- Use `syncClock: {now}` for Frond clock reads, separate from timers and gates.
- For accepted-query replacement, hold the request and assert stable node identity
  and readable prior accepted state, then complete it and assert the new query
  and result together. Add failure or cancellation when the application introduces
  a retention or stale-completion policy.
- For admission, hold the first action and attempt a second. Assert its domain
  consequence, such as one remote mutation or ordered persistence, rather than
  reproducing every scheduler mode.
- For cancellation or deadlines, prove owned consequences: an obsolete fee preview
  cannot replace a newer one, unknown remote acceptance remains unknown, or an
  old operation cannot release a new capability. Signal abortion alone does not
  establish those outcomes.
- For mutation/reconciliation, distinguish remote acceptance from follow-up
  refresh. Assert accepted mutation remains accepted when dependent refresh fails.
- For live data, assert domain folding, accepted-selector changes, gap recovery,
  or terminal outcomes the Resource adds. Generic first/final demand stays upstream.
- For cleanup, exercise the real release path and assert the capability's effect.
  A mocked finalizer count alone does not prove when runtime cleanup happens.
  Select partial-failure or release-order cases only for policy the leaf owns.

## Assertion and duplication limits

- Assert public results, caller outcomes, and meaningful effects. Exact calls or
  ordering belong only to an owned input or sequencing contract, not private
  transport batching envelopes, event counts, maps, or render counts.
- Derive expectations from requirements or independent worked values. Reject
  copied source, declarative inventories, CSS assertions, and snapshots of the
  current implementation. Exact representations need an independent public contract.
- Do not cast impossible generated values to test downstream rejection unless
  that owner explicitly owns semantic validation.
- Keep form snapshot independence and expected feedback in the form suite.
  Its one submit connection proves exact prepared input and real promise settlement.
  Node suites start from prepared fixtures and own execution outcomes.
- Do not repeat constructor/incarnation or finalizer-invocation cases solely to
  prove framework lifecycle. Add form lifecycle proof when the form owns an
  additional released capability with observable behavior.
- Test support directly only when nontrivial control or recording can conceal a
  defect not exposed by consumer suites. Fixtures and ready wrappers need no
  ceremonial suite.

## Graph and application acceptance

Add a headless graph slice only for an application-owned interaction lower suites
cannot prove. Boot the smallest real slice and replace its outside-world
capability. Avoid whole-graph suites and hand-maintained topology catalogs,
except one headless boot smoke test per platform or runtime profile that starts
the real composition root with controlled outside-world overrides and asserts
graph readiness.
Preserve boot-success and boot-failure coverage for each platform or runtime
profile, and hot-reload coverage where that host replaces runtimes in place.

Application acceptance uses the normal application root with construction-time
outside-world spec overrides. Keep Resources, workflow Nodes, forms, routes, and
Surfaces real. Preserve generated client types and the canonical transformer.
Fixture schemas and outcomes belong to test owners, not production transport.

Fixed browser profiles expose direct overrides rather than headless controllers,
deferred APIs, or mutable scenario registries. Use finite typed outcomes and
validate fixture inputs/outputs at their test boundary. Keep test selection private
to the test build; no alternate application root, product query switch, or browser
global. Production output excludes testing imports and fixture markers.

Browser suites prove visible assembled journeys; host suites prove focus and
rendering. Fixture-free production smoke launches the built production artifact
in its target host without testing imports or overrides and proves built
startup. Keep it distinct from the headless boot smoke, package input/failure
matrices, and backend behavior.

## Report evidence

Record exact commands and outcomes. An interrupted or unexecuted check remains
unverified. Preserve unique useful coverage until its replacement passes; remove
obsolete implementation-only cases without inventing replacement tests.

## References

- For package replacement names, controllers, and shared leaves, read
  [references/package-replacements.md](references/package-replacements.md).
- For clock control, harness lifetime, harness reads and synchronization, dependency replacement, leaf evidence, and headless and React host boundaries, read [references/harness.md](references/harness.md).
- For typed transport fixtures, fixed browser profiles, and form/workflow separation, read [references/transport-scenarios.md](references/transport-scenarios.md).
- For worked ownership, query replacement, admission, reconciliation, and cleanup examples, read [references/examples.md](references/examples.md).
