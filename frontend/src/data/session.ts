import * as Frond from "@frondruntime/core";
import { ignoreGraphFailure } from "../reporting";
import { unseal, type Sensitive } from "../sensitive";
import type { Session, Status } from "../api";
import { WalletApi, type WalletClient } from "./transport";
import { announceSignOut, listenSessionEvents } from "./sessionEvents";

export type AuthResponse = { readonly state: string; readonly csrfToken: string };

type SessionState = {
  readonly status: Status;
  /** Null while the BFF has no sessions to offer (integration or sessions not configured). */
  readonly session: Session | null;
  /** CSRF token of an unfinished sign-in waiting for its MFA code. */
  readonly challenge: string | null;
  /** Translation key of the last sign-in or sign-out message. */
  readonly notice: string;
  /** Increments whenever the signed-in identity changes. */
  readonly generation: number;
  /** The last generation whose cached wallet data was cleared. */
  readonly cleared: number;
};

type SessionSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly deps: { readonly api: Frond.Dep<typeof WalletApi> };
  readonly result: SessionState;
  readonly actions: {
    readonly refresh: Frond.ActionContract<void, void>;
    readonly signIn: Frond.ActionContract<{ readonly email: string; readonly password: Sensitive }, AuthResponse>;
    readonly signUp: Frond.ActionContract<
      { readonly email: string; readonly name: string; readonly password: Sensitive }, AuthResponse>;
    readonly verifyMfa: Frond.ActionContract<{ readonly code: string }, AuthResponse>;
    readonly signOut: Frond.ActionContract<void, void>;
    readonly expire: Frond.ActionContract<void, void>;
    readonly acknowledgeCleared: Frond.ActionContract<number, void>;
  };
}>;

/** Probe extraction: the one read of "who is signed in", shared by acquire and every action. */
async function readSession(client: WalletClient, signal: AbortSignal) {
  const status = await client.get<Status>("/status", signal);
  const session = status.integration === "configured" && status.sessions
    ? await client.get<Session>("/session", signal)
    : null;
  return { status, session };
}

/** The token for the next request: an unfinished sign-in's, else the session's. */
export const csrfOf = (state: SessionState): string | undefined => state.challenge ?? state.session?.csrfToken ?? undefined;

const identity = (session: Session | null) =>
  session?.state === "authenticated" ? `user:${session.principal?.id ?? ""}` : "anonymous";

/** The next state after a fresh read; a changed identity opens a new generation whose caches start empty. */
function next(current: SessionState, read: { status: Status; session: Session | null }, notice?: string): SessionState {
  const signedIn = read.session?.state === "authenticated";
  return {
    ...current,
    ...read,
    challenge: null,
    notice: signedIn ? "" : notice ?? current.notice,
    generation: identity(read.session) === identity(current.session) ? current.generation : current.generation + 1,
  };
}

/**
 * The signed-in session and every step that changes it. Wallet data nodes depend on this node;
 * the composition root clears them (evicting this node's dependents) for each new generation.
 */
export class SessionNode extends Frond.NodeBase<SessionSpec> {
  static readonly spec = Frond.serviceSpec.async<SessionSpec>({
    tag: Frond.tag("wallet/session"),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(() => ({ api: Frond.dep(WalletApi, Frond.Args.none) })),
    acquire: Frond.Driver.Acquire(async (ctx) => ({
      ...await readSession(ctx.deps.api.result.client, ctx.signal),
      challenge: null,
      notice: "",
      generation: 0,
      cleared: 0,
    })),
    // Held by the composition root: a request that finds the session gone, or a sign-out in another tab.
    live: Frond.Driver.Live({
      start: (ctx) => listenSessionEvents(() => void ctx.node.actions.expire().catch(ignoreGraphFailure)),
      // The resource does not depend on who observes it: a new reader keeps it running.
      update: () => undefined,
      stop: (_ctx, stopListening: () => void) => stopListening(),
    }),
    actions: {
      refresh: Frond.Driver.Action(async (ctx) => {
        const read = await readSession(ctx.deps.api.result.client, ctx.signal);
        ctx.setResult((current) => next(current, read));
      }, { admission: "join" }),
      signIn: Frond.Driver.Action(async (ctx, { password, ...input }) => {
        const body = { ...input, password: unseal(password) };
        const step = await authenticate(ctx.deps.api.result.client, "/auth/login", body, csrfOf(ctx.node.result), ctx.signal);
        ctx.setResult((current) => afterAuthentication(current, step));
        return step.response;
      }),
      signUp: Frond.Driver.Action(async (ctx, { password, ...input }) => {
        const body = { ...input, password: unseal(password) };
        const step = await authenticate(ctx.deps.api.result.client, "/auth/signup", body, csrfOf(ctx.node.result), ctx.signal);
        ctx.setResult((current) => afterAuthentication(current, step));
        return step.response;
      }),
      verifyMfa: Frond.Driver.Action(async (ctx, input) => {
        const step = await authenticate(ctx.deps.api.result.client, "/auth/mfa", input, csrfOf(ctx.node.result), ctx.signal);
        ctx.setResult((current) => afterAuthentication(current, step));
        return step.response;
      }),
      signOut: Frond.Driver.Action(async (ctx) => {
        const client = ctx.deps.api.result.client;
        const result = await client.send<{ upstreamRevoked: boolean }>("/auth/logout", {}, {
          csrf: csrfOf(ctx.node.result), signal: ctx.signal,
        });
        announceSignOut();
        const notice = result.upstreamRevoked
          ? "You have signed out."
          : "You have signed out locally. Sign-out at the identity provider could not be confirmed.";
        // Signed out either way: clear this tab even when the follow-up read fails.
        const read = await readSession(client, ctx.signal)
          .catch(() => ({ status: ctx.node.result.status, session: null }));
        ctx.setResult((current) => next(current, read, notice));
      }),
      expire: Frond.Driver.Action(async (ctx) => {
        const notice = "Your session has ended. Sign in again.";
        const read = await readSession(ctx.deps.api.result.client, ctx.signal)
          .catch(() => ({ status: ctx.node.result.status, session: null }));
        ctx.setResult((current) => next(current, read, notice));
      }, { admission: "join" }),
      acknowledgeCleared: Frond.Driver.Action(async (ctx, generation) => {
        if (generation > ctx.node.result.cleared) ctx.setResult((current) => ({ ...current, cleared: generation }));
      }),
    },
  });

  get signedIn(): boolean {
    return this.result.session?.state === "authenticated";
  }

  /** The token for the next request: an unfinished sign-in's, else the session's. */
  get csrfToken(): string | undefined {
    return csrfOf(this.result);
  }

  /** False while an identity change still waits for its cached data to be cleared. */
  get settled(): boolean {
    return this.result.cleared === this.result.generation;
  }
}

type AuthStep = { readonly response: AuthResponse; readonly read: Awaited<ReturnType<typeof readSession>> | null };

/** One sign-in step. An MFA challenge needs no session read: its token signs the next step. */
async function authenticate(
  client: WalletClient, path: string, body: unknown, csrf: string | undefined, signal: AbortSignal,
): Promise<AuthStep> {
  const response = await client.send<AuthResponse>(path, body, { csrf, signal });
  return { response, read: response.state === "mfa_required" ? null : await readSession(client, signal) };
}

const afterAuthentication = (current: SessionState, { response, read }: AuthStep): SessionState =>
  read ? next(current, read) : { ...current, challenge: response.csrfToken };
