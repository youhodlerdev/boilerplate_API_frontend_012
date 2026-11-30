import * as Frond from "@frondruntime/core";
import { seal, unseal, type Sensitive } from "../sensitive";
import { csrfOf, SessionNode } from "./session";
import { WalletApi, type WalletClient } from "./transport";

// Profile data: the customer's own sign-in settings. Like the shared wallet nodes, it depends on
// the session, so a new sign-in generation evicts it and settings never cross customers.

/** The customer's authenticator app (TOTP) factor, as `GET /auth/totp` reports it. */
export type AuthenticatorFactor = {
  readonly enabled: boolean;
  /** False where this wallet can show the setting but not change it (a local preview). */
  readonly canManage?: boolean;
  readonly localPreview?: boolean;
};

/** A prepared setup: the key to enter manually and the same key as a QR code image, both sealed. */
export type AuthenticatorSetup = { readonly secret: Sensitive; readonly qr: Sensitive };

type AuthenticatorSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly deps: {
    readonly api: Frond.Dep<typeof WalletApi>;
    readonly session: Frond.Dep<typeof SessionNode>;
  };
  readonly result: AuthenticatorFactor;
  readonly actions: {
    /** Checks the password and prepares a setup; nothing changes until `enable` confirms a code. */
    readonly prepare: Frond.ActionContract<{ readonly password: Sensitive }, AuthenticatorSetup>;
    /**
     * Confirms a prepared setup with a code from the app. The BFF ends the session on every device,
     * so the caller then refreshes `SessionNode` (the driver below says why this action does not).
     */
    readonly enable: Frond.ActionContract<{ readonly code: string }, void>;
    /** Removes the authenticator. Ends the session like `enable`. */
    readonly disable: Frond.ActionContract<{ readonly password: Sensitive; readonly code: string }, void>;
  };
}>;

const read = (client: WalletClient, signal: AbortSignal) => client.get<AuthenticatorFactor>("/auth/totp", signal);

/** The BFF answer to enabling or disabling: the session is gone, the factor has its new state. */
type FactorChange = { readonly state: string; readonly enabled: boolean };

/** Whether the signed-in customer uses an authenticator app, and the steps that change it. */
export class Authenticator extends Frond.NodeBase<AuthenticatorSpec> {
  static readonly spec = Frond.resourceSpec.async<AuthenticatorSpec>({
    tag: Frond.tag("wallet/authenticator"),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(() => ({
      api: Frond.dep(WalletApi, Frond.Args.none),
      session: Frond.dep(SessionNode, Frond.Args.none),
    })),
    acquire: Frond.Driver.Acquire(async (ctx) => read(ctx.deps.api.result.client, ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await read(ctx.deps.api.result.client, ctx.signal));
    }),
    actions: {
      prepare: Frond.Driver.Action(async (ctx, { password }) => {
        const setup = await ctx.deps.api.result.client.send<{ secret: string; qr: string }>(
          "/auth/totp/setup", { password: unseal(password) }, { csrf: csrfOf(ctx.deps.session.result), signal: ctx.signal },
        );
        return { secret: seal(setup.secret), qr: seal(setup.qr) };
      }),
      enable: Frond.Driver.Action(async (ctx, { code }) => {
        const change = await ctx.deps.api.result.client.send<FactorChange>("/auth/totp/enable", { code }, {
          csrf: csrfOf(ctx.deps.session.result), signal: ctx.signal,
        });
        // The session ended with this request, so the answer is the new state; a re-read would be refused.
        // The session refresh stays with the caller: this node depends on the session, and the new
        // generation evicts it, which would interrupt this action if it were still awaiting that refresh.
        ctx.setResult((current) => ({ ...current, enabled: change.enabled }));
      }),
      disable: Frond.Driver.Action(async (ctx, { password, code }) => {
        const change = await ctx.deps.api.result.client.send<FactorChange>("/auth/totp/disable", { password: unseal(password), code }, {
          csrf: csrfOf(ctx.deps.session.result), signal: ctx.signal,
        });
        ctx.setResult((current) => ({ ...current, enabled: change.enabled }));
      }),
    },
  });
}
