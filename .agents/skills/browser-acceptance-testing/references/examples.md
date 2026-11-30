# Browser acceptance examples

## Contents

- Journey ownership
- Semantic locators and visible outcomes
- Semantic readiness
- Fixture boundary
- Typed external outcomes
- Page objects and scenarios
- Forms and recovery
- Route and responsive evidence
- Browser failure evidence
- Production smoke
- Execution and diagnosis

## Journey ownership

Assign one spec to one Surface or one explicit cross-Surface journey, because a bootstrap spec otherwise accumulates unrelated acceptance contracts.

**Do**

- Let an Orders Surface spec prove direct entry, ready data, and local actions.
- Let a navigation spec prove its origin, transition, URL, and destination.
- Keep shared startup and browser failure capture in fixtures.

**Do not**

- Add every destination's data assertions to a navigation spec.
- Extend an application boot test with unrelated Profile, Beneficiaries, and Settings journeys.

Freeze the finite journey and viewport matrix before adding cases. Extend the existing owning journey when it already expresses the changed behavior.

Keep exact dependency inputs, call counts, admission, cancellation, ordering, and exhaustive validation branches in owner-local tests. Browser acceptance proves failures that remain possible when those owner-local contracts pass.

## Semantic locators and visible outcomes

Use role and accessible name when they identify the intended control, and assert the visible result after acting, because a successful click proves only that the action was delivered.

Playwright is one browser-runner choice; use the repo's existing runner and
fixture exports. Snippets assume its Playwright `test`, `expect`, `page`, and
`Page` bindings. Supply `labels` from the existing catalog for the scenario
locale through suite setup; do not copy English text into locators. For
locale-independent identity, use an unambiguous scoped role or stable test ID.
These snippets introduce no fixture adapter.

**Do**

```ts
await page.getByRole('button', {name: labels.retry}).click();
await expect(
  page.getByRole('heading', {name: labels.ordersTitle}),
).toBeVisible();
```

**Do not**

```ts
await page.getByRole('button', {name: labels.retry}).click();
```

Prefer labels for inputs. Use visible text or placeholders only when that text is the accepted user contract. Inspect the rendered accessibility tree before adding a selector or changing a multi-match locator.

## Semantic readiness

Wait for observable readiness with retrying assertions, because elapsed time does not establish that the application reached the required state.

**Do**

```ts
await page.getByRole('button', {name: labels.saveSettings}).click();
await expect(page.getByText(labels.settingsSaved)).toBeVisible();
```

**Do not**

```ts
await page.getByRole('button', {name: labels.saveSettings}).click();
await page.waitForTimeout(1000);
```

Use visibility, availability, URL, a relevant request or response, or a runner-side fixture observation as the readiness signal. Reserve polling for an external runner-side condition without a browser signal.

A request completing can establish synchronization, but the journey still needs its visible outcome. Keep exact protocol assertions with the owner.

Fix the readiness signal rather than using `networkidle`, manual polling loops, retries, or wider global timeouts.

## Fixture boundary

Run the real entrypoint, navigation host, application state owners, forms, Resources, and renderer. Replace an outside capability only at its declared boundary, because replacing an application owner skips the behavior under acceptance.

**Do**

- Let runner-owned fixtures choose deterministic external outcomes through the repo's declared adapter.
- Preserve the generated or canonical client capability when replacing transport.
- Control external credential verification or session responses only when the
  scenario requires controlled access. Keep the real application session owner
  and access policy; replace their declared outside-world dependency.
- Keep scenario selection and observation test-only.

**Do not**

- Replace the Resource, form, workflow, Surface, route, or component being exercised.
- Add browser globals, hidden test routes, fixture-selection queries, or fixture-aware production branches.
- Teach page objects or browser actions to configure the backend scenario.

The repo owns the replacement mechanism. A construction-time dependency override is one possible adapter; this reference does not prescribe a test build profile, interception layer, or fixture server.

Give each test an isolated browser context and independent scenario data. Share an app server only when browser and scenario state remain isolated. Parallel tests cannot mutate one global scenario; use isolated fixture state or an explicit test or worker identity for shared external observations.

Bound parallelism for the environment. Use serial execution only when an identified external system requires ordered shared state.

## Typed external outcomes

Derive fixture operation names, inputs, outputs, and operation types from the canonical transport contract, because hand-written method bags can drift from the application capability.

For a fixture adapter that supplies typed transport outcomes:

- Validate incoming operation input before choosing its outcome.
- Validate fixed outcomes when declaring the scenario.
- Use the repo's schema library and canonical transformer for transformed values.
- Check compile-time compatibility as well as runtime decoding; neither replaces the other.
- Prefer schemas exported or generated with the backend contract. Label a consumer-owned schema as a contract mirror rather than proof of backend semantics.
- Declare only outcomes required by the finite journey matrix.

Keep a typed outcome table and shared dispatch at the adapter owner rather than duplicating procedure selection across scenarios. Do not grow backend storage, session algorithms, sockets, or business rules inside a deterministic fixture.

Add a fixture test only for a distinct mapping or composition defect that schema checks and the browser journey would miss. Acquire the relevant real owners when proving composition; a direct client call proves dispatch and decoding alone.

## Page objects and scenarios

Let fixtures own dependencies and lifecycle, page objects own stable locators and user operations for one region, and scenarios own action order and expected outcomes, because mixing those responsibilities hides what the journey proves.

**Do**

```ts
class SettingsPage {
  constructor(private readonly page: Page) {}

  async saveDisplayName(name: string): Promise<void> {
    await this.page.getByLabel(labels.displayName).fill(name);
    await this.page.getByRole('button', {name: labels.saveSettings}).click();
  }
}

test('saves the display name', async ({page}) => {
  const settings = new SettingsPage(page);

  await page.goto('/settings');
  await expect(
    page.getByRole('heading', {name: labels.settingsTitle}),
  ).toBeVisible();

  await settings.saveDisplayName('Morgan');

  await expect(page.getByText(labels.settingsSaved)).toBeVisible();
});
```

**Do not**

- Make `saveDisplayName` select a transport scenario.
- Hide the success assertion inside the page-object operation.
- Make one page object coordinate unrelated Surfaces.

Keep shared support local to the suite and use its existing import mapping. Do not publish an application-local fixture as a workspace package solely to shorten imports.

## Forms and recovery

Admit a negative browser case when the user observes the failure and the application owns a recovery or disposition, because transport and validation branch matrices already belong to their owners.

**Do**

For an accepted Settings save-recovery journey, arrange a failed save followed by success through the runner-owned fixture. Edit through the real form, submit, assert visible failure and the promised retained input, then retry and assert success.

**Do not**

Enumerate every transport exception, schema failure, validation permutation, and internal Node state as separate browser cases.

A form journey can prove edit behavior, validation presentation, submission, declared pending behavior, failure and retry, success, Resource reconciliation, and navigation or notification outcomes. Include only the steps required by its accepted contract.

Drive the mutation through the external replacement and real application owner. Inspecting a fixture call ledger or invoking a form helper directly does not establish the user path.

Prove a short-lived root fallback at its React boundary with a deliberately suspended child. Do not add a browser-global flag or `MutationObserver` solely to catch a transient render in acceptance.

## Route and responsive evidence

Choose route and viewport cases by materially different user behavior, because a Cartesian product of routes, widths, states, and dismissals expands execution without identifying a new contract.

| Journey contract | Browser evidence |
| --- | --- |
| Direct entry | Canonical URL, applicable access result, visible ready or recovery state. |
| Navigation | Origin, visible action, URL, and destination. |
| History | Agreed browser Back and Forward outcomes. |
| Back or Close | Agreed destination or dismissal and usable resulting UI. |
| Keyboard | Reachable control, usable focus, submission or dismissal, and visible result. |
| Responsive continuity | Promised entered state and next action remain usable across presentations. |
| Invalid or unmatched entry | Visible recovery rather than an internal routing assertion. |

**Do**

Exercise the accepted dialog journey at representative compact and wide widths. Assert that its controls are usable and dismissal produces the agreed outcome. Add breakpoint-specific geometry only when the accepted layout contract requires it.

**Do not**

Repeat every route and failure at every viewport, compare incidental CSS values, or assert DOM identity to prove retained state.

Keep appearance, token application, screenshot regression, and styling fidelity with Storybook. Geometry such as a reachable action or stable modal footer belongs in acceptance only when it is itself an accepted usability contract.

Do not read Frond Hub events, Node fields, revisions, provider identity, or portal identity as continuity evidence. Use the `frond-runtime-testing` skill for owner-local runtime contracts.

Browser acceptance establishes web behavior. It does not establish native device behavior.

## Browser failure evidence

Capture browser failures in the base fixture, because a visible heading can coexist with a broken application.

Fail on uncaught page errors, unexpected console errors, and failed document or script requests. Allow only exact, documented optional-development failures.

**Do**

Retain the error, relevant request failure, trace, screenshot, and runner result needed to identify the failed contract.

**Do not**

Suppress all console errors, ignore all failed requests, or convert infrastructure interruption into a passing journey.

Keep capture and teardown with fixtures rather than repeating listeners in each scenario.

## Production smoke

Run smoke against the production artifact with production-like configuration and normal runtime construction, because fixture-backed acceptance cannot prove that testing dependencies stayed out of the deployable application.

**Do**

- Use no test profile or fixture override controller.
- Load one safe public route and require one visible application state.
- Fail on boot, document, script, and uncaught browser errors.
- Check the production artifact for fixture imports and test-only markers: the
  fixture adapter's scenario-selection globals, route or query names, and
  override-controller identifiers. Derive the concrete list from that adapter;
  do not invent markers or flag ordinary production test IDs.

**Do not**

Use the deterministic acceptance profile as production smoke or repeat the complete journey, viewport, Node, and appearance matrices.

Treat smoke as the repo's declared release or pre-merge gate rather than an ordinary iteration loop. Fixture-backed acceptance proves assembled application behavior against controlled input; it does not establish production transport or backend behavior.

## Execution and diagnosis

Use the repo's acceptance command and server owner, because a diagnostic raw run can bypass lifecycle and evidence checks.

Wait for server and entry-bundle readiness. Check fresh result artifacts; static discovery, type checks, and previous artifacts are not a current browser pass.

Classify the failure before editing:

| Failure class | Owner to investigate |
| --- | --- |
| Product defect | Application owner whose accepted behavior failed. |
| Assertion drift | Locator or assertion that no longer expresses the accepted contract. |
| Fixture defect | External outcome, isolation, or adapter composition. |
| Browser/runtime defect | Reproduction at the relevant published boundary. |
| Aborted infrastructure | Server, bundle, browser startup, or interrupted execution. |

Fix the owner rather than adding retries, broader selectors, ignored errors, or serial execution to hide the failure.

Rerun the narrowest affected scenario. Report the actual route, actions, visible outcome evidence, command, fresh artifact, and remaining blocker. Distinguish passing, failed, aborted, and unrun checks.
