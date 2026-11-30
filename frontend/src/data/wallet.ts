import * as Frond from "@frondruntime/core";
import { ignoreGraphFailure } from "../reporting";
import type { Account, Balance, Network, Operation, Page, Pair } from "../api";
import type { Verification } from "../VerificationStatus";
import { csrfOf, SessionNode } from "./session";
import { WalletApi } from "./transport";

// Shared wallet data. Every node depends on the session, so a new sign-in generation evicts it
// (see SessionBoundary) and cached data never crosses users or sign-outs.
const sessionDeps = () => ({
  api: Frond.dep(WalletApi, Frond.Args.none),
  session: Frond.dep(SessionNode, Frond.Args.none),
});
type SessionDeps = {
  readonly api: Frond.Dep<typeof WalletApi>;
  readonly session: Frond.Dep<typeof SessionNode>;
};
const accountPath = (accountId: string) => `/accounts/${encodeURIComponent(accountId)}`;

type CapabilitiesSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly deps: SessionDeps;
  readonly result: { readonly capabilities: string[] };
}>;
/** What the signed-in customer may do; screens offer only the actions listed here. */
export class WalletCapabilities extends Frond.NodeBase<CapabilitiesSpec> {
  static readonly spec = Frond.resourceSpec.async<CapabilitiesSpec>({
    tag: Frond.tag("wallet/capabilities"),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ctx.deps.api.result.client.get("/wallet/capabilities", ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.get("/wallet/capabilities", ctx.signal));
    }),
  });

  can(capability: string): boolean {
    return this.result.capabilities.includes(capability);
  }
}

type AccountsSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly deps: SessionDeps;
  readonly result: Page<Account>;
  readonly actions: {
    /** Creates an account; a retry of the same request reuses its idempotency key. */
    readonly create: Frond.ActionContract<{ readonly name: string; readonly key: string }, Account>;
  };
}>;
/** The customer's client accounts, every page. */
export class ClientAccounts extends Frond.NodeBase<AccountsSpec> {
  static readonly spec = Frond.resourceSpec.async<AccountsSpec>({
    tag: Frond.tag("wallet/accounts"),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ctx.deps.api.result.client.getAll<Account>("/accounts", ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.getAll<Account>("/accounts", ctx.signal));
    }),
    actions: {
      create: Frond.Driver.Action(async (ctx, { name, key }) => {
        const client = ctx.deps.api.result.client;
        const account = await client.send<Account>("/accounts", { display_name: name }, {
          csrf: csrfOf(ctx.deps.session.result), key, signal: ctx.signal,
        });
        ctx.setResult(await client.getAll<Account>("/accounts", ctx.signal));
        return account;
      }),
    },
  });

  get accounts(): Account[] {
    return this.result.items;
  }

  get active(): Account[] {
    return this.result.items.filter(({ status }) => status === "active");
  }
}

type AccountArgs = { readonly accountId: string };

type AccountSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AccountArgs;
  readonly key: Frond.Key.Structure<AccountArgs>;
  readonly deps: SessionDeps;
  readonly result: Account;
}>;
/** One account read by ID, for pages addressed by URL. */
export class ClientAccount extends Frond.NodeBase<AccountSpec> {
  static readonly spec = Frond.resourceSpec.async<AccountSpec>({
    tag: Frond.tag("wallet/account"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.get<Account>(accountPath(ctx.args.accountId), ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.get<Account>(accountPath(ctx.args.accountId), ctx.signal));
    }),
  });
}

/** How often shown balances re-read while the page is visible. */
export const balanceRefreshMs = 45_000;

type BalancesSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AccountArgs;
  readonly key: Frond.Key.Structure<AccountArgs>;
  readonly deps: SessionDeps;
  readonly result: { readonly items: Balance[] };
  readonly actions: { readonly reload: Frond.ActionContract<void, void> };
}>;
/** One account's balances, shared by cards, overview and dialogs, and re-read while observed. */
export class AccountBalances extends Frond.NodeBase<BalancesSpec> {
  static readonly spec = Frond.resourceSpec.async<BalancesSpec>({
    tag: Frond.tag("wallet/account-balances"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.get(`${accountPath(ctx.args.accountId)}/balances`, ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.get(`${accountPath(ctx.args.accountId)}/balances`, ctx.signal));
    }),
    actions: {
      reload: Frond.Driver.Action(async (ctx) => {
        ctx.setResult(await ctx.deps.api.result.client.get(`${accountPath(ctx.args.accountId)}/balances`, ctx.signal));
      }, { admission: "join" }),
    },
    // A wall-clock tick while some view shows these balances; hidden pages skip the read.
    live: Frond.Driver.Live({
      start: (ctx) => window.setInterval(() => {
        if (document.visibilityState === "visible") void ctx.node.actions.reload().catch(ignoreGraphFailure);
      }, balanceRefreshMs),
      // The resource does not depend on who observes it: a new reader keeps it running.
      update: () => undefined,
      stop: (_ctx, timer: number) => window.clearInterval(timer),
    }),
  });

  balance(asset: string): Balance | undefined {
    return this.result.items.find((row) => row.asset === asset);
  }
}

type VerificationSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly deps: SessionDeps;
  readonly result: Verification;
  readonly actions: {
    /** Requests a provider link: `{}` resumes an existing applicant, applicant details start one. */
    readonly start: Frond.ActionContract<Record<string, string>, { readonly verification_link: string }>;
  };
}>;
/** The customer's verification status and whether they can open or start a verification. */
export class CustomerVerification extends Frond.NodeBase<VerificationSpec> {
  static readonly spec = Frond.resourceSpec.async<VerificationSpec>({
    tag: Frond.tag("wallet/verification"),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ctx.deps.api.result.client.get<Verification>("/verification", ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.get<Verification>("/verification", ctx.signal));
    }),
    actions: {
      start: Frond.Driver.Action(async (ctx, input) =>
        ctx.deps.api.result.client.send<{ verification_link: string }>("/verification/start", input, {
          csrf: csrfOf(ctx.deps.session.result), signal: ctx.signal,
        })),
    },
  });

  get verified(): boolean {
    return this.result.status === "verified";
  }
}

type CatalogSpec<T> = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly deps: SessionDeps;
  readonly result: Page<T>;
}>;
/** Active crypto networks and their assets. */
export class NetworkCatalog extends Frond.NodeBase<CatalogSpec<Network>> {
  static readonly spec = Frond.resourceSpec.async<CatalogSpec<Network>>({
    tag: Frond.tag("wallet/catalog-networks"),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.getAll<Network>("/wallet/catalog/networks", ctx.signal)),
  });

  get assets(): Set<string> {
    return new Set(this.result.items.flatMap(({ assets }) => assets));
  }
}
export class FiatAssetCatalog extends Frond.NodeBase<CatalogSpec<string>> {
  static readonly spec = Frond.resourceSpec.async<CatalogSpec<string>>({
    tag: Frond.tag("wallet/catalog-fiat"),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.getAll<string>("/wallet/catalog/fiat", ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.getAll<string>("/wallet/catalog/fiat", ctx.signal));
    }),
  });
}
/** Active conversion pairs. */
export class PairCatalog extends Frond.NodeBase<CatalogSpec<Pair>> {
  static readonly spec = Frond.resourceSpec.async<CatalogSpec<Pair>>({
    tag: Frond.tag("wallet/catalog-pairs"),
    key: () => Frond.Key.singleton(),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.getAll<Pair>("/wallet/catalog/pairs", ctx.signal)),
  });

  get active(): Pair[] {
    return this.result.items.filter((pair) => pair.active);
  }
}

type HistoryArgs = { readonly accountId: string; readonly family: string };
type HistorySpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: HistoryArgs;
  readonly key: Frond.Key.Structure<HistoryArgs>;
  readonly deps: SessionDeps;
  readonly result: Page<Operation>;
}>;
const historyPath = ({ accountId, family }: HistoryArgs) =>
  `${accountPath(accountId)}/history?${new URLSearchParams({ family })}`;
/** Every operation of one family on one account. */
export class AccountHistory extends Frond.NodeBase<HistorySpec> {
  static readonly spec = Frond.resourceSpec.async<HistorySpec>({
    tag: Frond.tag("wallet/account-history"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, family: args.family }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.getAll<Operation>(historyPath(ctx.args), ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.getAll<Operation>(historyPath(ctx.args), ctx.signal));
    }),
  });
}
