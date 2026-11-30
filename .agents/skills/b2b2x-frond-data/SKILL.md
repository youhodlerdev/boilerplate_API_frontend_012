---
name: b2b2x-frond-data
description: Project supplement to the official Frond skills for the B2B2X client wallet. Use when adding or changing wallet data or actions in frontend/src/data/ — session, accounts, balances, capabilities, deposits, withdrawals, recipients, history, prices, profile — when refreshing data after a mutation, or when reviewing Frond usage in this repository.
---

This supplement only tightens the six official `frond-*` skills (`frond-node-authoring`, `frond-graph-topology`, `frond-node-testing`, `frond-react`, `frond-debugging`, `frond-review`). Load the matching official skill first. On any API or doctrine disagreement the official skill and the installed `@frondruntime/core` source win.

## Scope and packages

- Use only the public npm packages `@frondruntime/core` and `@frondruntime/react` (both 0.7.0; react pins core exactly; react requires React 19) with their peers `effect` 4.x, `mobx` 6 and `mobx-react-lite`. Read the installed package's `README.md`, `MIGRATION-*.md` and `dist/index.d.ts` before relying on an API.
- Do not copy code, patches or node packages from private repositories such as `ui-andaria` or `ui-b2b2x`; take ideas only.
- All wallet data and wallet mutations go through the graph. There is no `useResource`, `useWalletData` or direct `api()` call in screens; only `data/transport.ts` (and the BFF-session leaf `data/sessionEvents.ts`) touch the network or browser session events.
- Weigh bundle cost and report before/after gzip totals when adding dependencies. The full migration (adding `@frondruntime/react`) moved the frontend from about 450 KB to 462 KB gzip in total.

## Layout

- [data/runtime.tsx](../../../frontend/src/data/runtime.tsx) — composition root: the one runtime, created outside React with `development: import.meta.env.DEV` and `eventBufferSize` 512 in development, 0 in production; started in `main.tsx` before the first render; `FrondProvider`; the `SessionBoundary` bridge.
- [data/transport.ts](../../../frontend/src/data/transport.ts) — `WalletApi` leaf: `client.get`, `client.getAll` (every page), `client.send` (POST with CSRF and the caller's idempotency key).
- [data/session.ts](../../../frontend/src/data/session.ts) — `SessionNode`: status, session, MFA challenge, notice; actions `signIn`, `signUp`, `verifyMfa`, `signOut`, `expire`, `refresh`. `csrfOf(result)` gives the token for actions.
- [data/wallet.ts](../../../frontend/src/data/wallet.ts) — shared reads: capabilities, accounts (with `create`), one account, balances (live 45 s re-read while observed), verification (with `start`), catalogs, per-family account history.
- `data/payments.ts` (deposits, endpoints, instructions, readiness, intents, recipients, operations), `data/history.ts` (paged and combined history), `data/market.ts` (prices, chart), `data/profile.ts` (authenticator).
- [data/DataBoundary.tsx](../../../frontend/src/data/DataBoundary.tsx) — `DataBoundary`, `Loading`, `Failure`, `sourceError`, `failureText`. [data/testing.ts](../../../frontend/src/data/testing.ts) — client stub, session override, fixtures; never imported by production code.

## Session boundary

- Every wallet node depends on `WalletApi` and `SessionNode` (`sessionDeps` in `data/wallet.ts`), directly or through its dependencies. Copy that pattern for new nodes; a node that does not reach `SessionNode` survives sign-out and leaks data across customers.
- `SessionNode` increments `generation` whenever the signed-in identity changes. `SessionBoundary` evicts the session's dependents for each new generation and acknowledges it; the signed-in shell renders wallet data only while `session.settled`.
- An action that ends the session (sign-out, enabling or disabling TOTP) is evicted with its node if it is still running when the boundary clears. Finish the action, then refresh the session from the caller.

## Resources and actions

- One resource per API read. `resourceSpec.async`, `Key.singleton()` for session-wide data, `Key.structure({...})` over the minimal args otherwise. Paginated lists use `client.getAll`; a cursor is node identity only for a deliberately paged view.
- Results are API payloads as typed in [api.ts](../../../frontend/src/api.ts) plus getters. No loading or error fields; Frond owns readiness.
- Committed results are read-only and frozen in development. Never write to `node.result` or sort, push or splice an array taken from it; copy first (`[...items].sort(...)`) or change it through `ctx.setResult` / `ctx.patchResult`. Test fixtures handed to a node are frozen too: `createWalletClientStub` answers with a copy so a test can keep changing its own fixture.
- Mutations are actions on the node whose data they change. The caller keeps the idempotency key and passes it in the input; the action sends with `csrfOf(ctx.deps.session.result)`, re-reads and commits with `ctx.setResult` before returning. Refresh other affected nodes (balances, history) from the caller, or with `ctx.refreshDep` when they are dependencies.
- Polling is a `Live` driver tick on the node that owns the data, never a component effect.
- Failures reach the UI wrapped (`ActionFailed`/`AcquireFailed` → cause). Use `failureText(error)` for messages and `sourceError(error)` to test a `RequestError` code; never parse Frond error strings.

## Failures and reporting

- Only defects open an exception report (`failure-classification` rule 6). `frontend/src/reporting/` owns it: the runtime sink reports a Frond failure once, at the node that failed; `DataBoundary` reports render defects (read failures already reach the sink); the React root reports uncaught render errors; window handlers, installed before the runtime is created, report uncaught errors and rejections. API answers, refusals, session demands, transport failures, evictions (a sign-in change, a module replaced), aborts and a refresh of a node not read yet (screens refresh what a change affects whether or not they read it) are expected and dropped by `isExpectedFailure`; an undecodable response (`invalid_upstream_response`) is a defect.
- A voided graph call whose failure the screen shows (Retry, Refresh, a live tick) ends with `.catch(ignoreGraphFailure)`, never `.catch(() => undefined)`: graph failures settle quietly, anything else is reported as a defect of the calling code.
- `reporting/posthog.ts` is the provider boundary. The client is unconfigured and `capture` resolves without sending until the project has PostHog settings; then only `capture` changes. Map a report to its fingerprint and Frond tags, never to the error's own fields: an action failure carries the action input.
- After changing the runtime's composition (sinks, startup, the composition root), reload the page fully before trusting startup behaviour; HMR replaces the runtime but not everything that started before it.

## Sensitive values

- Passwords and the authenticator setup key travel through the graph as `Sensitive` (`frontend/src/sensitive.ts`, Effect `Redacted`): forms `seal` what the customer types, drivers `unseal` only to send it, and only the authenticator form unseals the key to show it. A sealed value prints as `<redacted>` in action failures, error reports, logs and devtools.
- `tests/unit/sensitive.test.ts` lists the files allowed to `unseal` and checks that a failed sign-in does not expose the password. Extend the list deliberately, with the reason in review.

## React

- Read with `FrondReact.useNode` and `useNodes` only inside `observer` components (development runtimes throw `FrondReactUsageError` outside one; production silently stops updating), under a `DataBoundary` sized to the region that may load or fail. `useNodeRead` only where a region must render pending or error inline (decorative reads such as the account colour, fan-out pickers); comment why.
- Components import `@frondruntime/core` only for `Frond.Args.none`. No alias hooks, no `useEffect` for data; effects are render-local (focus, copy feedback, QR drawing, layout) or a commented bridge.

## Verification

- Node tests use the Frond test harness with `createWalletClientStub` and `signedInSessionOverride` (see `tests/unit/*-data.test.ts`): request paths, bodies, CSRF and keys, result commits, failure causes, eviction with the session. Each recorded call carries the operation's `signal`; `hold(route)` keeps the next request to a route in flight, to test cancellation, overlapping operations and what is shown meanwhile (an aborted signal rejects it with an AbortError, as `fetch` does).
- Run `npm run typecheck`, `npx vitest run`, `npm run build`, then `npx playwright test` (e2e serves the built `dist/`) and `npm run test:e2e:dev`, which serves a development build from `dist/e2e-dev` with Frond's checks on (frozen results, `useNode` only inside `observer`) and fails any journey with an uncaught page error.
- A live driver whose resource does not depend on who observes it has an empty `update` hook, so a new reader keeps it running instead of restarting it.
- To observe a running development build, start the devtools hub with `npm run frond:hub` (Bun, loopback only); `data/runtime.tsx` attaches development runtimes to it at the default `shape` value ceiling. Never raise the ceiling to `full` or attach production builds: results hold session tokens and balances. The project `.mcp.json` registers the hub's MCP endpoint as the `frond` server; see `frond-debugging` for its tools.
- Run the `frond-react`, `frond-node-authoring` and `frond-graph-topology` checks against `frontend/src` and justify each remaining `useEffect`.
