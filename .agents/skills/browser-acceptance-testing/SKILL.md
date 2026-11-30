---
name: browser-acceptance-testing
description: Authors and reviews browser acceptance tests for real user journeys, semantic locators, stable test IDs, deterministic external fixtures, and browser failure evidence. Applies to Playwright-style suites, route entry, keyboard use, recovery, and cross-boundary behavior.
metadata:
  ui-vault-group: frontend
---

# Browser acceptance testing

## Scenario boundary

- Exercise the real route, application state owners, forms, and renderer together. Replace an outside capability at its declared boundary when deterministic input is needed; replacing the application owner would skip the behavior under acceptance.
- Freeze the finite journey and viewport matrix before adding cases. Extend the existing owning journey when possible, and keep unrelated features out of bootstrap specs.
- Keep exhaustive input branches, exact transport payloads, call counts, cancellation, and ordering in owner-local tests. Browser acceptance proves cross-boundary behavior such as direct entry, history, submission, keyboard use, recovery, and responsive continuity.
- Arrange only the state that makes the scenario meaningful, act through visible UI, and assert its visible outcome. A helper-only assertion or successful click does not establish browser behavior.
- Inspect the installed runner API, current official documentation, existing fixtures, and nearest page object before adding another harness. Use the repository's runner and fixture adapter; this skill does not select a unit-test runner, schema library, or backend replacement mechanism.

## Locator contract

Prefer locators in this order:

1. Role and accessible name for interactive semantics.
2. A label for input, or visible text or placeholder when that text is the accepted user contract.
3. A stable semantic test ID when accessible semantics cannot distinguish the intended target honestly.

- Inspect the rendered accessibility tree before adding selectors. A multi-match locator indicates missing scope or identity, not a reason to select the first match.
- Scope to the visible region or domain entity. Avoid CSS paths, XPath, implementation classes, framework structure, and ordinal positions unless order itself is the contract.
- Use test IDs for repeated entity identity, non-semantic state, or deliberate geometry, clipping, scroll, and portal anchors. Add IDs to applicable owners rather than every wrapper.
- Supplement test-ID selection with role, accessible name, and visible-outcome assertions where applicable; an ID does not prove accessibility.
- Keep mutable display values and translations out of identity. Prefer a static
  repeated ID scoped by the entity root when no independent domain identity is
  needed. Resolve accessible names and expected text from the catalog for the
  scenario locale. For locale-independent identity, use an unambiguous scoped
  role or stable test ID.

## Test ID ownership

- Define an ID at the production component or domain owner and place it on the actual asserted control or value. Trace forwarding through shared components and portals; a container ID does not identify distinct descendant actions.
- Keep finite IDs as complete searchable literals, using an exhaustive dictionary for a finite variant union. Avoid prefix builders, transformed enum values, and computed fallbacks that hide the contract.
- For an open domain whose accepted contract requires identity in the ID, keep one complete template at its owner and interpolate only that identity with documented casing. Keep ID construction out of a global registry.
- Keep expected ID literals independent in browser tests rather than importing production constants; changing both sides together can hide contract drift.
- Reuse the same ID across responsive presentations of the same element. If both presentations coexist, scope to the active owner; use distinct IDs only when the accepted scenario needs a distinction that scoping cannot express.
- Add a descendant ID prop only when consumers need different values. Forward caller-supplied IDs to the rendered host. For a library-owned input without a public ID prop, use its unique role inside the identified control rather than mutating library DOM.
- Preserve existing IDs unless the contract changes. Update consumers and record the locator migration together; hidden elements or new product behavior are not fixes for a stale selector.
- Inventory reachable actions and rendering conditions, including nested clear, remove, retry, copy, options, and dismissal controls. Check each new ID reaches its host and is unique within its locator scope in mounted UI states. Source inventory alone cannot establish browser coverage.

## Assertions and waiting

- Use the runner's retrying assertions on observable UI state. In Playwright, prefer web-first locator assertions rather than reading a value once and asserting the snapshot.
- Wait for semantic readiness: visibility, availability, URL, a relevant request or response, or a runner-side fixture observation. Reserve polling for an external runner-side condition with no browser signal.
- Fixed sleeps, `waitForTimeout`, `networkidle`, manual polling loops, and widened global timeouts conceal missing readiness contracts. Fix the signal at its owner.
- Assert a visible outcome after every meaningful action. Keep exact protocol assertions in owner-local tests; when a browser journey crosses that boundary, assert the outcome produced by the real application owner.
- Assert geometry only when geometry is the accepted contract. Treat React, DOM, portal, and provider identity as diagnostics rather than evidence of user-visible continuity.

## Fixtures and isolation

- Give each test an isolated browser context and independent scenario data. Bound parallelism for the environment; use serial execution only when a real external system requires ordered shared state and that limitation is explicit.
- Let runner-owned fixtures select deterministic external outcomes through the repository's declared adapter. Keep test globals, hidden test routes, fixture-selection queries, and fixture-aware branches out of production UI.
- Preserve real application owners when using an external replacement. Choose the replacement boundary in test setup rather than teaching page objects or browser actions to configure the backend scenario.
- Fixtures own dependencies and lifecycle. Page objects own stable locators and user operations for one region. Scenarios own action order and expected outcomes.
- Keep shared support local to the suite. Use its existing import mapping instead of publishing an application-local fixture as a workspace package solely to shorten imports.
- Parallel tests cannot mutate one global scenario. Use isolated fixture state or an explicit test or worker identity for shared external observations.
- Fail on uncaught page errors, unexpected console errors, and failed document or script requests. Allow only exact documented optional-development failures rather than broad error suppression.

## Execution and diagnosis

- Use the repository's acceptance command and server owner. Share an app server only when browser and scenario state remain isolated. Do not launch a competing server or substitute a diagnostic raw run for the declared acceptance workflow.
- Wait for server and entry-bundle readiness before executing the journey. Validate fresh result artifacts; static discovery or a previous passing artifact is not a current browser pass.
- Capture trace, screenshot, console, relevant request failures, and runner results when they help identify the failed contract.
- Classify failure before editing: product defect, assertion drift, fixture defect, browser/runtime defect, or aborted infrastructure. Fix its owner rather than adding retries, broader selectors, ignored errors, or serial mode to hide it.
- Rerun the narrowest affected scenario after the fix and report the actual route, actions, outcome evidence, commands run, and remaining blocker. Distinguish failed, aborted, and unrun checks from passing checks.

## References

- For test ID naming, ownership, forwarding, responsive scoping, and coverage checks, read [references/test-ids.md](references/test-ids.md).
- For worked browser journeys, fixture boundaries, page objects, recovery, production smoke, and failure diagnosis, read [references/examples.md](references/examples.md).
