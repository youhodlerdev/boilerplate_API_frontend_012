---
name: b2b2x-frond-data
description: Project supplement to the official Frond skills for the B2B2X client wallet. Use when adding or changing wallet data or actions in frontend/src/data/ — session, accounts, balances, capabilities, deposits, withdrawals, recipients, history, prices, profile — when refreshing data after a mutation, or when reviewing Frond usage in this repository.
---

This supplement only tightens the six official `frond-*` skills (`frond-node-authoring`, `frond-graph-topology`, `frond-node-testing`, `frond-react`, `frond-debugging`, `frond-review`). Load the matching official skill first. On any API or doctrine disagreement the official skill and the installed `@frondruntime/core` source win.

## Scope and packages

- Use only the public npm packages `@frondruntime/core` and `@frondruntime/react` (both 0.5.0; react pins core exactly) with their peers `effect` 4.x, `mobx` 6 and `mobx-react-lite`. Read the installed package's `README.md`, `MIGRATION-*.md` and `dist/index.d.ts` before relying on an API.
- Do not copy code, patches or node packages from private repositories such as `ui-andaria` or `ui-b2b2x`; take ideas only.
- All wallet data and wallet mutations go through the graph. There is no `useResource`, `useWalletData` or direct `api()` call in screens; only `data/transport.ts` (and the BFF-session leaf `data/sessionEvents.ts`) touch the network or browser session events.
- Weigh bundle cost and report before/after gzip totals when adding dependencies. The full migration (adding `@frondruntime/react`) moved the frontend from about 450 KB to 462 KB gzip in total.

## Layout

- [data/runtime.tsx](../../../frontend/src/data/runtime.tsx) — composition root: the one runtime, created outside React, started in `main.tsx` before the first render; `FrondProvider`; the `SessionBoundary` bridge.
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
- Mutations are actions on the node whose data they change. The caller keeps the idempotency key and passes it in the input; the action sends with `csrfOf(ctx.deps.session.result)`, re-reads and commits with `ctx.setResult` before returning. Refresh other affected nodes (balances, history) from the caller, or with `ctx.refreshDep` when they are dependencies.
- Polling is a `Live` driver tick on the node that owns the data, never a component effect.
- Failures reach the UI wrapped (`ActionFailed`/`AcquireFailed` → cause). Use `failureText(error)` for messages and `sourceError(error)` to test a `RequestError` code; never parse Frond error strings.

## React

- Read with `FrondReact.useNode` inside `observer` components, under a `DataBoundary` sized to the region that may load or fail. `useNodeRead` only where a region must render pending or error inline (decorative reads such as the account colour, fan-out pickers); comment why.
- Components import `@frondruntime/core` only for `Frond.Args.none`. No alias hooks, no `useEffect` for data; effects are render-local (focus, copy feedback, QR drawing, layout) or a commented bridge.

## Verification

- Node tests use the Frond test harness with `createWalletClientStub` and `signedInSessionOverride` (see `tests/unit/*-data.test.ts`): request paths, bodies, CSRF and keys, result commits, failure causes, eviction with the session.
- Run `npm run typecheck`, `npx vitest run`, `npm run build`, then `npx playwright test` (e2e serves the built `dist/`).
- Run the `frond-react`, `frond-node-authoring` and `frond-graph-topology` checks against `frontend/src` and justify each remaining `useEffect`.
