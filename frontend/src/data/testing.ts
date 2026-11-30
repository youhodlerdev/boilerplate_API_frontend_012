import * as FrondTest from "@frondruntime/core/testing";
import type { Page, Session, Status } from "../api";
import { SessionNode } from "./session";
import { WalletApi, type SendOptions, type WalletClient } from "./transport";

// Test support for wallet nodes. Production modules never import this file.

export type ClientCall = {
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly body?: unknown;
  readonly csrf?: string;
  readonly key?: string;
  /** The node operation's signal: aborted when the read or action is cancelled or evicted. */
  readonly signal?: AbortSignal;
};
/** A canned response, or a function of the call; a thrown error (such as a RequestError) fails the request. */
export type ClientRoute = unknown | ((call: ClientCall) => unknown);

/**
 * A request held in flight by `hold`: answer it from its route, fail it, or let its signal abort it.
 * `release` and `fail` may come before the request arrives; a request whose signal is already
 * aborted rejects at once.
 */
export type HeldRequest = {
  /** Resolves with the call once the request arrives. */
  readonly arrived: Promise<ClientCall>;
  /** Answers the held request from its route. */
  readonly release: () => void;
  /** Fails the held request, as a transport or API failure would. */
  readonly fail: (error: unknown) => void;
};

const abortError = () => new DOMException("The request was aborted.", "AbortError");

/**
 * Controller for the wallet BFF: answers "GET /path" and "POST /path" from `routes`, records every
 * call with its signal, and installs itself with `override`. List reads (`getAll`) take a page or
 * an item array. `hold(route)` keeps the next request to a route in flight, to test cancellation,
 * overlapping operations and what is shown meanwhile; an aborted signal rejects a held request
 * with an AbortError, as `fetch` does.
 */
export function createWalletClientStub(routes: Record<string, ClientRoute> = {}) {
  const calls: ClientCall[] = [];
  const holds = new Map<string, ((call: ClientCall) => Promise<void>)[]>();
  const hold = (route: string): HeldRequest => {
    let arrive!: (call: ClientCall) => void;
    const arrived = new Promise<ClientCall>((resolve) => { arrive = resolve; });
    // The test may decide before the request arrives; the decision waits for it.
    let decide!: (outcome: { readonly error?: unknown; readonly failed: boolean }) => void;
    const decision = new Promise<{ readonly error?: unknown; readonly failed: boolean }>((resolve) => { decide = resolve; });
    const gate = (call: ClientCall) => new Promise<void>((resolve, reject) => {
      arrive(call);
      if (call.signal?.aborted) return reject(abortError());
      call.signal?.addEventListener("abort", () => reject(abortError()), { once: true });
      void decision.then(({ error, failed }) => failed ? reject(error) : resolve());
    });
    holds.set(route, [...holds.get(route) ?? [], gate]);
    return { arrived, release: () => decide({ failed: false }), fail: (error) => decide({ error, failed: true }) };
  };
  const answer = async (call: ClientCall) => {
    calls.push(call);
    const key = `${call.method} ${call.path}`;
    if (!(key in routes)) throw new Error(`Unexpected request: ${key}`);
    const gate = holds.get(key)?.shift();
    if (gate) await gate(call);
    const route = routes[key];
    // Answer with a copy: Frond freezes committed results in development, so a fixture the test
    // keeps changing must never become a node's result by reference.
    const value = typeof route === "function" ? await (route as (call: ClientCall) => unknown)(call) : route;
    return structuredClone(value);
  };
  const client: WalletClient = {
    get: async <T>(path: string, signal: AbortSignal) => await answer({ method: "GET", path, signal }) as T,
    getAll: async <T>(path: string, signal: AbortSignal) => {
      const result = await answer({ method: "GET", path, signal });
      return (Array.isArray(result) ? { items: result, next_page_token: null } : result) as Page<T>;
    },
    send: async <T>(path: string, body: unknown, { csrf, key, signal }: SendOptions) =>
      await answer({ method: "POST", path, body, csrf, key, signal }) as T,
  };
  return { calls, client, hold, routes, override: { from: WalletApi, to: FrondTest.readySpec(WalletApi, { client }) } };
}

export const statusFixture = (overrides: Partial<Status> = {}): Status =>
  ({ integration: "configured", sessions: true, signup: true, ...overrides });

export const signedInFixture = (overrides: Partial<Session> = {}): Session => ({
  state: "authenticated",
  csrfToken: "csrf-test",
  principal: { id: "principal-1", display_name: "Test Customer", email: "customer@example.test" },
  ...overrides,
});

/** A settled signed-in session for nodes that only need its token. */
export const signedInSessionOverride = (session: Session = signedInFixture()) => ({
  from: SessionNode,
  to: FrondTest.readySpec(SessionNode, {
    status: statusFixture(), session, challenge: null, notice: "", generation: 1, cleared: 1,
  }),
});
