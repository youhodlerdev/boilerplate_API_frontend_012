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
};
/** A canned response, or a function of the call; a thrown error (such as a RequestError) fails the request. */
export type ClientRoute = unknown | ((call: ClientCall) => unknown);

/**
 * Controller for the wallet BFF: answers "GET /path" and "POST /path" from `routes`, records every
 * call, and installs itself with `override`. List reads (`getAll`) take a page or an item array.
 */
export function createWalletClientStub(routes: Record<string, ClientRoute> = {}) {
  const calls: ClientCall[] = [];
  const answer = async (call: ClientCall) => {
    calls.push(call);
    const key = `${call.method} ${call.path}`;
    if (!(key in routes)) throw new Error(`Unexpected request: ${key}`);
    const route = routes[key];
    return typeof route === "function" ? (route as (call: ClientCall) => unknown)(call) : structuredClone(route);
  };
  const client: WalletClient = {
    get: async <T>(path: string) => await answer({ method: "GET", path }) as T,
    getAll: async <T>(path: string) => {
      const result = await answer({ method: "GET", path });
      return (Array.isArray(result) ? { items: result, next_page_token: null } : result) as Page<T>;
    },
    send: async <T>(path: string, body: unknown, { csrf, key }: SendOptions) =>
      await answer({ method: "POST", path, body, csrf, key }) as T,
  };
  return { calls, client, routes, override: { from: WalletApi, to: FrondTest.readySpec(WalletApi, { client }) } };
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
