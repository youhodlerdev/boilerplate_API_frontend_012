import * as Frond from "@frondruntime/core";
import { ignoreGraphFailure } from "../reporting";
import { RequestError, type Network, type Page } from "../api";
import type { AssetKind } from "../assetCatalog";
import { csrfOf, SessionNode } from "./session";
import { WalletApi, type WalletClient } from "./transport";
import { AccountBalances, FiatAssetCatalog, WalletCapabilities } from "./wallet";

// Deposits, withdrawals, conversions, transfers, recipients and operation details. Every node
// depends on the session, so a new sign-in generation evicts it with the rest of the wallet data.

const sessionDeps = () => ({
  api: Frond.dep(WalletApi, Frond.Args.none),
  session: Frond.dep(SessionNode, Frond.Args.none),
});
type SessionDeps = {
  readonly api: Frond.Dep<typeof WalletApi>;
  readonly session: Frond.Dep<typeof SessionNode>;
};
type CapabilityDeps = SessionDeps & { readonly capabilities: Frond.Dep<typeof WalletCapabilities> };
const capabilityDeps = () => ({ ...sessionDeps(), capabilities: Frond.dep(WalletCapabilities, Frond.Args.none) });

/** The BFF's wallet paths take the account ID as issued (UUIDs), exactly as the screens always sent them. */
const walletPath = (accountId: string) => `/wallet/accounts/${accountId}`;

export type Money = { value: string; currency: string };
export type FiatPayoutMethod = { rail: string; display_name: string; currencies: string[] };
export type Readiness = {
  routes: {
    rail: string;
    currency: string;
    availability: string;
    attribution_mode?: "virtual_account" | "payment_reference" | null;
    reasons: { source: string; code: string }[];
  }[];
};
export type Destination = {
  id: string;
  rail_class: "fiat" | "crypto";
  status: string;
  scope_ref: string;
  crypto_routing?: {
    asset: string;
    network: string;
    label: string | null;
    destination: { address: string; memo: string | null };
  };
  fiat_routing?: {
    fiat_rail: string;
    currency: string;
    beneficiary_name: string;
    reference_hint: string | null;
    bank_coordinates: Record<string, unknown>;
  };
};
export type FiatDepositDetails = {
  asset: string;
  fiat_rail: string;
  beneficiary_name?: string | null;
  reference?: string | null;
  bank_details?: Record<string, unknown> | null;
};
export type Endpoint = {
  id: string;
  status: string;
  rail_class: string;
  crypto_routing?: {
    asset: string;
    network: string;
    endpoint?: { address: string; memo?: string | null } | null;
  } | null;
  fiat_routing?: FiatDepositDetails | null;
  failure?: { code: string };
};
export type CryptoEndpoint = Endpoint & { crypto_routing: NonNullable<Endpoint["crypto_routing"]> };
export type FiatDepositInstruction = {
  id: string;
  expires_at?: string | null;
  fiat_routing: FiatDepositDetails;
};
/** An operation as the confirmation and the operation read return it. */
export type OperationResult = {
  id: string;
  status: string;
  principal_amount: Money;
  failure_reason?: string | null;
  approval_ref?: { approval_id: string } | null;
};
export type OperationDetail = OperationResult & {
  created_at?: string;
  fee_summary?: { total: Money } | null;
  target_amount?: Money | null;
};
export type Preview = {
  id: string;
  expires: string;
  preview: {
    fee_summary: { total: Money };
    to_amount?: Money;
    recipient?: Destination;
  };
  command: {
    kind: string;
    amount: Money;
    target?: string;
    destination?: string;
    inline_destination?: { network: string; address: string; memo: string | null };
    to?: string;
  };
};
export type Rail = "crypto" | "fiat";

/** The API error behind a failed request, however many Frond failures wrap it. */
export function requestErrorOf(error: unknown): RequestError | undefined {
  let current = error;
  for (let depth = 0; depth < 8 && current && typeof current === "object"; depth++) {
    if (current instanceof RequestError) return current;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}
export const isVerificationRequired = (error: unknown) =>
  requestErrorOf(error)?.code === "client_verification_required";

// Route helpers shared by the nodes and the screens.

export const depositRouteKey = (asset: string, channel: string) => `${asset}|${channel}`;
export type CryptoRoute = { key: string; asset: string; channel: string; networkLabel: string };
export const cryptoDepositRoutes = (networks: Network[] = []): CryptoRoute[] =>
  networks.filter((network) => network.active).flatMap((network) =>
    network.assets.map((asset) => ({
      key: depositRouteKey(asset, network.code),
      asset,
      channel: network.code,
      networkLabel: network.display_name,
    })),
  );
/** Active crypto routes grouped by asset, assets in alphabetical order. */
export function groupCryptoRoutes(networks?: Network[]) {
  const groups = new Map<string, CryptoRoute[]>();
  for (const route of cryptoDepositRoutes(networks)) {
    const group = groups.get(route.asset);
    if (group) group.push(route);
    else groups.set(route.asset, [route]);
  }
  return new Map([...groups].sort(([a], [b]) => a.localeCompare(b)));
}
export const fiatDepositRoutes = (readiness?: Readiness | null) =>
  (readiness?.routes ?? []).map((route) => ({
    key: depositRouteKey(route.currency, route.rail),
    asset: route.currency,
    channel: route.rail,
    label: `${route.currency} · ${route.rail.replaceAll("_", " ")}`,
    mode: route.attribution_mode,
    available: route.availability === "available",
    eligible: route.availability === "available" || route.reasons.every(
      (reason) => reason.source === "runtime" && reason.code !== "fiat_party_not_supported",
    ),
  }));
export const currentCryptoEndpoints = (items: Endpoint[] = []) =>
  items.filter((item): item is CryptoEndpoint =>
    Boolean(item.crypto_routing) && (item.status === "active" || item.status === "provisioning"));
export const cryptoEndpointKey = ({ crypto_routing: route }: CryptoEndpoint) => depositRouteKey(route.asset, route.network);

// ---------------------------------------------------------------------------------------------
// Catalog-like reads per account

type DepositNetworksArgs = { readonly accountId: string; readonly view: "available" | "eligible" };
type DepositNetworksSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: DepositNetworksArgs;
  readonly key: Frond.Key.Structure<DepositNetworksArgs>;
  readonly deps: SessionDeps;
  readonly result: Page<Network>;
}>;
const depositNetworksPath = ({ accountId, view }: DepositNetworksArgs) =>
  `${walletPath(accountId)}/crypto-deposit-networks?view=${view}`;
/** Crypto networks an account can deposit on: `available` now, or `eligible` once enabled. */
export class CryptoDepositNetworks extends Frond.NodeBase<DepositNetworksSpec> {
  static readonly spec = Frond.resourceSpec.async<DepositNetworksSpec>({
    tag: Frond.tag("wallet/crypto-deposit-networks"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, view: args.view }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.getAll<Network>(depositNetworksPath(ctx.args), ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.getAll<Network>(depositNetworksPath(ctx.args), ctx.signal));
    }),
  });

  /** Active routes grouped by asset. */
  get groups() {
    return groupCryptoRoutes(this.result.items);
  }
}

type AccountArgs = { readonly accountId: string };
type AccountPageSpec<T> = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AccountArgs;
  readonly key: Frond.Key.Structure<AccountArgs>;
  readonly deps: SessionDeps;
  readonly result: Page<T>;
}>;

/** Crypto networks one account may withdraw on, with the assets usable on each right now. */
export class CryptoWithdrawalNetworks extends Frond.NodeBase<AccountPageSpec<Network>> {
  static readonly spec = Frond.resourceSpec.async<AccountPageSpec<Network>>({
    tag: Frond.tag("wallet/crypto-withdrawal-networks"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ctx.deps.api.result.client.getAll<Network>(
      `${walletPath(ctx.args.accountId)}/crypto-withdrawal-networks`, ctx.signal)),
  });
}

/** Fiat rails and currencies an account can pay out to. */
export class FiatPayoutMethods extends Frond.NodeBase<AccountPageSpec<FiatPayoutMethod>> {
  static readonly spec = Frond.resourceSpec.async<AccountPageSpec<FiatPayoutMethod>>({
    tag: Frond.tag("wallet/fiat-payout-methods"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ctx.deps.api.result.client.getAll<FiatPayoutMethod>(
      `${walletPath(ctx.args.accountId)}/fiat-payout-methods`, ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.getAll<FiatPayoutMethod>(
        `${walletPath(ctx.args.accountId)}/fiat-payout-methods`, ctx.signal));
    }),
  });

  get currencies(): string[] {
    return this.result.items.flatMap((method) => method.currencies);
  }
}

type RailArgs = { readonly accountId: string; readonly rail: Rail };
type WithdrawalAssetsSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: RailArgs;
  readonly key: Frond.Key.Structure<RailArgs>;
  readonly deps: SessionDeps;
  readonly result: Page<string>;
}>;
/** Assets an account can withdraw on one rail. */
export class WithdrawalAssets extends Frond.NodeBase<WithdrawalAssetsSpec> {
  static readonly spec = Frond.resourceSpec.async<WithdrawalAssetsSpec>({
    tag: Frond.tag("wallet/withdrawal-assets"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, rail: args.rail }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ctx.deps.api.result.client.getAll<string>(
      `${walletPath(ctx.args.accountId)}/withdrawal-assets?rail=${ctx.args.rail}`, ctx.signal)),
  });
}

// ---------------------------------------------------------------------------------------------
// Funding: readiness, endpoints, deposit instructions and the requests that create them

type ReadinessSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AccountArgs;
  readonly key: Frond.Key.Structure<AccountArgs>;
  readonly deps: CapabilityDeps;
  readonly result: Readiness;
}>;
/** Probe extraction: a customer who may read neither endpoints nor instructions has no funding routes to read. */
async function readReadiness(ctx: { deps: Frond.ResolvedDeps<CapabilityDeps>; args: AccountArgs; signal: AbortSignal }) {
  const { capabilities, api } = ctx.deps;
  if (!capabilities.can("funding_endpoints.read") && !capabilities.can("deposit_instructions.read")) return { routes: [] };
  return api.result.client.get<Readiness>(`${walletPath(ctx.args.accountId)}/readiness`, ctx.signal);
}
/** Which deposit routes an account can use now, and why the others are unavailable. */
export class FundingReadiness extends Frond.NodeBase<ReadinessSpec> {
  static readonly spec = Frond.resourceSpec.async<ReadinessSpec>({
    tag: Frond.tag("wallet/funding-readiness"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId }),
    dependencies: Frond.dependencies(capabilityDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => readReadiness(ctx)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await readReadiness(ctx));
    }),
  });

  get fiatRoutes() {
    return fiatDepositRoutes(this.result);
  }
}

type EndpointsState = {
  readonly items: Endpoint[];
  /** True once the BFF confirmed it issued every missing crypto address for a verified customer. */
  readonly issued: boolean;
};
type EndpointsSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: RailArgs;
  readonly key: Frond.Key.Structure<RailArgs>;
  readonly deps: CapabilityDeps;
  readonly result: EndpointsState;
  readonly actions: {
    /** Requests deposit details for one route with the caller's idempotency key, then rereads the list. */
    readonly provision: Frond.ActionContract<{ readonly routing: Record<string, string>; readonly key: string }, Endpoint>;
    /** Rereads the list; the provisioning poll uses it. */
    readonly reload: Frond.ActionContract<void, void>;
  };
}>;
/** How often a provisioning deposit address is checked while someone looks at it. */
export const provisioningPollMs = 3_000;

/**
 * Probe extraction: the endpoint list as acquire, refresh and every action read it.
 * For crypto it first asks the BFF to issue every missing deposit address (`endpoints/ensure`) until a
 * verified customer's request succeeds, so the first read after verification lists all networks
 * without one request per network. The BFF does nothing for an unverified customer; a failed or
 * unverified attempt is retried on the next explicit refresh, never by the poll.
 */
async function readEndpoints(
  ctx: { deps: Frond.ResolvedDeps<CapabilityDeps>; args: RailArgs; signal: AbortSignal },
  issued: boolean,
  ensure: boolean,
): Promise<EndpointsState> {
  const { api, capabilities, session } = ctx.deps;
  const { accountId, rail } = ctx.args;
  if (!capabilities.can("funding_endpoints.read")) return { items: [], issued: true };
  const client = api.result.client;
  if (ensure && rail === "crypto" && !issued && capabilities.can("funding_endpoints.provision")) {
    try {
      const result = await client.send<{ verified: boolean; requested: unknown[] }>(
        `${walletPath(accountId)}/endpoints/ensure`, {}, { csrf: csrfOf(session.result), signal: ctx.signal });
      issued = result.verified;
    } catch {
      // Best effort: the deposit form still requests an address per network.
    }
  }
  const page = await client.getAll<Endpoint>(`${walletPath(accountId)}/endpoints?rail=${rail}`, ctx.signal);
  return { items: page.items, issued };
}

/** An account's funding endpoints on one rail: crypto deposit addresses or fiat virtual accounts. */
export class FundingEndpoints extends Frond.NodeBase<EndpointsSpec> {
  static readonly spec = Frond.resourceSpec.async<EndpointsSpec>({
    tag: Frond.tag("wallet/funding-endpoints"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, rail: args.rail }),
    dependencies: Frond.dependencies(capabilityDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => readEndpoints(ctx, false, true)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await readEndpoints(ctx, ctx.node.result.issued, true));
    }),
    actions: {
      provision: Frond.Driver.Action(async (ctx, { routing, key }) => {
        const endpoint = await ctx.deps.api.result.client.send<Endpoint>(
          `${walletPath(ctx.args.accountId)}/endpoints`,
          { rail_class: ctx.args.rail, routing },
          { csrf: csrfOf(ctx.deps.session.result), key, signal: ctx.signal },
        );
        ctx.setResult(await readEndpoints(ctx, ctx.node.result.issued, false));
        return endpoint;
      }),
      reload: Frond.Driver.Action(async (ctx) => {
        ctx.setResult(await readEndpoints(ctx, ctx.node.result.issued, false));
      }, { admission: "join" }),
    },
    // A provisioning address becomes active shortly: while a view shows these endpoints, poll
    // until none is provisioning.
    live: Frond.Driver.Live({
      start: (ctx) => globalThis.setInterval(() => {
        if (ctx.node.result.items.some(({ status }) => status === "provisioning"))
          void ctx.node.actions.reload().catch(ignoreGraphFailure);
      }, provisioningPollMs),
      // The resource does not depend on who observes it: a new reader keeps it running.
      update: () => undefined,
      stop: (_ctx, timer: ReturnType<typeof setInterval>) => globalThis.clearInterval(timer),
    }),
  });

  get provisioning(): boolean {
    return this.result.items.some(({ status }) => status === "provisioning");
  }

  /** The active or provisioning crypto endpoint for one route. */
  cryptoEndpoint(routeKey: string): CryptoEndpoint | undefined {
    return currentCryptoEndpoints(this.result.items).find((item) => cryptoEndpointKey(item) === routeKey);
  }
}

type InstructionsSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AccountArgs;
  readonly key: Frond.Key.Structure<AccountArgs>;
  readonly deps: CapabilityDeps;
  readonly result: Page<FiatDepositInstruction>;
  readonly actions: {
    /** Creates pooled-account instructions for one route with the caller's idempotency key, then rereads. */
    readonly create: Frond.ActionContract<
      { readonly asset: string; readonly fiat_rail: string; readonly key: string }, FiatDepositInstruction>;
  };
}>;
const instructionsPath = (accountId: string) => `${walletPath(accountId)}/fiat-deposit-instructions`;
async function readInstructions(ctx: { deps: Frond.ResolvedDeps<CapabilityDeps>; args: AccountArgs; signal: AbortSignal }) {
  if (!ctx.deps.capabilities.can("deposit_instructions.read")) return { items: [], next_page_token: null };
  return ctx.deps.api.result.client.getAll<FiatDepositInstruction>(instructionsPath(ctx.args.accountId), ctx.signal);
}
/** Fiat deposit instructions (a pooled account and the customer's payment reference). */
export class FiatDepositInstructions extends Frond.NodeBase<InstructionsSpec> {
  static readonly spec = Frond.resourceSpec.async<InstructionsSpec>({
    tag: Frond.tag("wallet/fiat-deposit-instructions"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId }),
    dependencies: Frond.dependencies(capabilityDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => readInstructions(ctx)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await readInstructions(ctx));
    }),
    actions: {
      create: Frond.Driver.Action(async (ctx, { asset, fiat_rail, key }) => {
        const instruction = await ctx.deps.api.result.client.send<FiatDepositInstruction>(
          instructionsPath(ctx.args.accountId), { asset, fiat_rail },
          { csrf: csrfOf(ctx.deps.session.result), key, signal: ctx.signal },
        );
        ctx.setResult(await readInstructions(ctx));
        return instruction;
      }),
    },
  });

  /** Instructions that have not expired. */
  current(now = Date.now()): FiatDepositInstruction[] {
    return this.result.items.filter(({ expires_at }) => !expires_at || Date.parse(expires_at) > now);
  }
}

type AccessSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AccountArgs;
  readonly key: Frond.Key.Structure<AccountArgs>;
  readonly deps: SessionDeps;
  readonly result: { readonly refused: boolean };
  readonly actions: {
    readonly refuse: Frond.ActionContract<void, void>;
    readonly reset: Frond.ActionContract<void, void>;
  };
}>;
/**
 * Whether the BFF refused this account's last deposit-details request until the customer is
 * verified. The requests below set it; the deposit dialog shows verification instead of the form
 * and resets it when the customer rechecks their status or closes the dialog.
 */
export class DepositAccess extends Frond.NodeBase<AccessSpec> {
  static readonly spec = Frond.resourceSpec.async<AccessSpec>({
    tag: Frond.tag("wallet/deposit-access"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async () => ({ refused: false })),
    actions: {
      refuse: Frond.Driver.Action(async (ctx) => {
        if (!ctx.node.result.refused) ctx.setResult({ refused: true });
      }),
      reset: Frond.Driver.Action(async (ctx) => {
        if (ctx.node.result.refused) ctx.setResult({ refused: false });
      }),
    },
  });
}

/** The outcome of an automatic deposit-details request. */
type RequestState = { readonly refused: boolean };

type EndpointRequestArgs = {
  readonly accountId: string;
  readonly rail: Rail;
  readonly asset: string;
  /** Crypto network or fiat rail. */
  readonly channel: string;
  /** The caller's idempotency key: a retry of this request reuses it, a new request uses a new one. */
  readonly key: string;
};
type EndpointRequestSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: EndpointRequestArgs;
  readonly key: Frond.Key.Structure<EndpointRequestArgs>;
  readonly deps: SessionDeps & {
    readonly endpoints: Frond.Dep<typeof FundingEndpoints>;
    readonly access: Frond.Dep<typeof DepositAccess>;
  };
  readonly result: RequestState;
}>;
/**
 * The deposit details a customer asked for on one route. Reading it requests an endpoint when the
 * route has none yet, so choosing a route (or opening the dialog on one) is all it takes; a retry
 * re-acquires with the same key. A refusal pending verification is an outcome, not a failure.
 */
export class DepositEndpointRequest extends Frond.NodeBase<EndpointRequestSpec> {
  static readonly spec = Frond.resourceSpec.async<EndpointRequestSpec>({
    tag: Frond.tag("wallet/deposit-endpoint-request"),
    key: (args) => Frond.Key.structure({ ...args }),
    dependencies: Frond.dependencies((args: EndpointRequestArgs) => ({
      ...sessionDeps(),
      endpoints: Frond.dep(FundingEndpoints, { accountId: args.accountId, rail: args.rail }),
      access: Frond.dep(DepositAccess, { accountId: args.accountId }),
    })),
    acquire: Frond.Driver.Acquire(async (ctx) => {
      const { accountId: _account, rail, asset, channel, key } = ctx.args;
      const { endpoints, access } = ctx.deps;
      const exists = rail === "crypto"
        ? Boolean(endpoints.cryptoEndpoint(depositRouteKey(asset, channel)))
        : endpoints.result.items.some(({ status, fiat_routing }) => (status === "active" || status === "provisioning") &&
          fiat_routing?.asset === asset && fiat_routing.fiat_rail === channel);
      if (exists) return { refused: false };
      const routing: Record<string, string> = rail === "crypto" ? { asset, network: channel } : { asset, fiat_rail: channel };
      try {
        await endpoints.actions.provision({ routing, key });
        return { refused: false };
      } catch (error) {
        if (!isVerificationRequired(error)) throw error;
        await access.actions.refuse();
        return { refused: true };
      }
    }),
  });
}

type InstructionRequestArgs = {
  readonly accountId: string;
  readonly asset: string;
  readonly fiatRail: string;
  readonly key: string;
};
type InstructionRequestSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: InstructionRequestArgs;
  readonly key: Frond.Key.Structure<InstructionRequestArgs>;
  readonly deps: SessionDeps & {
    readonly instructions: Frond.Dep<typeof FiatDepositInstructions>;
    readonly access: Frond.Dep<typeof DepositAccess>;
  };
  readonly result: RequestState;
}>;
/** Like DepositEndpointRequest, for a pooled-account route that issues payment instructions. */
export class DepositInstructionRequest extends Frond.NodeBase<InstructionRequestSpec> {
  static readonly spec = Frond.resourceSpec.async<InstructionRequestSpec>({
    tag: Frond.tag("wallet/deposit-instruction-request"),
    key: (args) => Frond.Key.structure({ ...args }),
    dependencies: Frond.dependencies((args: InstructionRequestArgs) => ({
      ...sessionDeps(),
      instructions: Frond.dep(FiatDepositInstructions, { accountId: args.accountId }),
      access: Frond.dep(DepositAccess, { accountId: args.accountId }),
    })),
    acquire: Frond.Driver.Acquire(async (ctx) => {
      const { asset, fiatRail, key } = ctx.args;
      const { instructions, access } = ctx.deps;
      if (instructions.current().some(({ fiat_routing }) => fiat_routing.asset === asset && fiat_routing.fiat_rail === fiatRail))
        return { refused: false };
      try {
        await instructions.actions.create({ asset, fiat_rail: fiatRail, key });
        return { refused: false };
      } catch (error) {
        if (!isVerificationRequired(error)) throw error;
        await access.actions.refuse();
        return { refused: true };
      }
    }),
  });
}

// ---------------------------------------------------------------------------------------------
// What an account card offers: the asset choices behind "Add assets"

type RoutesArgs = {
  readonly accountId: string;
  /** Whether the customer may withdraw, so fiat payout currencies count as choices. */
  readonly payouts: boolean;
};
type RoutesSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: RoutesArgs;
  readonly key: Frond.Key.Structure<RoutesArgs>;
  readonly deps: {
    readonly networks: Frond.Dep<typeof CryptoDepositNetworks>;
    readonly readiness: Frond.Dep<typeof FundingReadiness>;
    readonly fiatCatalog: Frond.Dep<typeof FiatAssetCatalog>;
    readonly payouts?: Frond.Dep<typeof FiatPayoutMethods>;
  };
  readonly result: RoutesArgs;
  readonly actions: { readonly reload: Frond.ActionContract<void, void> };
}>;
/**
 * Fan-out over the reads that decide which assets an active account can add: eligible deposit networks,
 * fiat catalog, deposit readiness and, for customers who may withdraw, payout methods. It reads as one unit
 * (any failure fails it) and `reload` refreshes each read; the choices are computed when read.
 */
export class AccountAssetRoutes extends Frond.NodeBase<RoutesSpec> {
  static readonly spec = Frond.facadeSpec.async<RoutesSpec>({
    tag: Frond.tag("wallet/account-asset-routes"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, payouts: args.payouts }),
    dependencies: Frond.dependencies((args: RoutesArgs) => ({
      networks: Frond.dep(CryptoDepositNetworks, { accountId: args.accountId, view: "eligible" }),
      readiness: Frond.dep(FundingReadiness, { accountId: args.accountId }),
      fiatCatalog: Frond.dep(FiatAssetCatalog, Frond.Args.none),
      ...(args.payouts ? { payouts: Frond.dep(FiatPayoutMethods, { accountId: args.accountId }) } : {}),
    })),
    acquire: Frond.Driver.Acquire(async (ctx) => ({ ...ctx.args })),
    actions: {
      reload: Frond.Driver.Action(async (ctx) => {
        await Promise.all([
          ctx.refreshDep("networks"),
          ctx.refreshDep("readiness"),
          ctx.refreshDep("fiatCatalog"),
          ...(ctx.args.payouts ? [ctx.refreshDep("payouts")] : []),
        ]);
      }, { admission: "join" }),
    },
  });

  get choices(): Map<string, AssetKind> {
    const choices = new Map<string, AssetKind>();
    for (const asset of this.deps.networks.groups.keys()) choices.set(asset, "crypto");
    for (const asset of this.deps.fiatCatalog.result.items) {
      if (!choices.has(asset)) choices.set(asset, "fiat");
    }
    for (const { asset, eligible } of this.deps.readiness.fiatRoutes) {
      if (eligible && !choices.has(asset)) choices.set(asset, "fiat");
    }
    // Frond resolves declared dependencies only; the optional one is present when args.payouts is.
    const payouts = (this.deps as unknown as { readonly payouts?: FiatPayoutMethods }).payouts;
    for (const asset of payouts?.currencies ?? []) {
      if (!choices.has(asset)) choices.set(asset, "fiat");
    }
    return choices;
  }
}

type WorkspaceArgs = { readonly accountIds: readonly string[] };
type WorkspaceBalancesSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: WorkspaceArgs;
  readonly key: Frond.Key.Structure<WorkspaceArgs>;
  readonly deps: Readonly<Record<string, Frond.Dep<typeof AccountBalances>>>;
  readonly result: WorkspaceArgs;
}>;
/**
 * Fan-out over several accounts' shared balance nodes, read as one unit for account pickers that
 * show each account's available amount. Figures are read from the balance nodes when shown.
 */
export class WorkspaceBalances extends Frond.NodeBase<WorkspaceBalancesSpec> {
  static readonly spec = Frond.facadeSpec.async<WorkspaceBalancesSpec>({
    tag: Frond.tag("wallet/workspace-balances"),
    key: (args) => Frond.Key.structure({ accountIds: [...args.accountIds] }),
    dependencies: Frond.dependencies((args: WorkspaceArgs) => Object.fromEntries(
      args.accountIds.map((accountId) => [accountId, Frond.dep(AccountBalances, { accountId })]))),
    acquire: Frond.Driver.Acquire(async (ctx) => ({ accountIds: [...ctx.args.accountIds] })),
  });

  /** The available amount of one asset in one account, "0" when it holds none. */
  available(accountId: string, asset: string): string | undefined {
    const balances = this.deps[accountId];
    return balances ? balances.balance(asset)?.available ?? "0" : undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Operations: previews and confirmations, recipients, operation details

type IntentChallenge = { readonly type: "two_factor"; readonly intentId: string };
type IntentsResult = { readonly items: Preview[]; readonly challenge: IntentChallenge | null };
type IntentsSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AccountArgs;
  readonly key: Frond.Key.Structure<AccountArgs>;
  readonly deps: SessionDeps;
  readonly result: IntentsResult;
  readonly actions: {
    /** Quotes an operation. A preview is not pending until its confirmation was attempted. */
    readonly preview: Frond.ActionContract<Record<string, unknown>, Preview>;
    /** Confirms a preview, then rereads the account's unconfirmed operations. */
    readonly confirm: Frond.ActionContract<{ readonly intentId: string }, OperationResult | null>;
    readonly solveChallenge: Frond.ActionContract<{ readonly intentId: string; readonly code: string }, OperationResult>;
    readonly cancelChallenge: Frond.ActionContract<{ readonly intentId: string }, void>;
    readonly reload: Frond.ActionContract<void, void>;
  };
}>;
const intentsPath = (accountId: string) => `${walletPath(accountId)}/intents`;
const readIntents = (client: WalletClient, accountId: string, signal: AbortSignal) =>
  client.get<{ items: Preview[] }>(intentsPath(accountId), signal);
const confirmIntent = (client: WalletClient, intentId: string, csrf: string | undefined, signal: AbortSignal) =>
  client.send<OperationResult>(`/wallet/intents/${encodeURIComponent(intentId)}/confirm`, {}, { csrf, signal });
/** An account's operations whose outcome is not confirmed yet, and the preview/confirm steps that create them. */
export class PendingIntents extends Frond.NodeBase<IntentsSpec> {
  static readonly spec = Frond.resourceSpec.async<IntentsSpec>({
    tag: Frond.tag("wallet/pending-intents"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ({
      ...await readIntents(ctx.deps.api.result.client, ctx.args.accountId, ctx.signal), challenge: null,
    })),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      const list = await readIntents(ctx.deps.api.result.client, ctx.args.accountId, ctx.signal);
      ctx.setResult(current => ({ ...current, ...list }));
    }),
    actions: {
      preview: Frond.Driver.Action(async (ctx, body) =>
        ctx.deps.api.result.client.send<Preview>(`${walletPath(ctx.args.accountId)}/preview`, body, {
          csrf: csrfOf(ctx.deps.session.result), signal: ctx.signal,
        })),
      confirm: Frond.Driver.Action(async (ctx, { intentId }) => {
        const client = ctx.deps.api.result.client;
        let result: OperationResult;
        try {
          result = await confirmIntent(client, intentId, csrfOf(ctx.deps.session.result), ctx.signal);
        } catch (error) {
          if (!(error instanceof RequestError) || error.code !== "step_up_required") throw error;
          ctx.setResult(current => ({ ...current, challenge: { type: "two_factor", intentId } }));
          return null;
        }
        const list = await readIntents(client, ctx.args.accountId, ctx.signal);
        ctx.setResult({ ...list, challenge: null });
        return result;
      }, { admission: "reject" }),
      solveChallenge: Frond.Driver.Action(async (ctx, { intentId, code }) => {
        if (ctx.node.result.challenge?.intentId !== intentId)
          throw new RequestError(409, "preview_expired");
        const client = ctx.deps.api.result.client;
        const csrf = csrfOf(ctx.deps.session.result);
        await client.send("/auth/step-up", { code }, { csrf, signal: ctx.signal });
        const result = await confirmIntent(client, intentId, csrf, ctx.signal);
        const list = await readIntents(client, ctx.args.accountId, ctx.signal);
        ctx.setResult({ ...list, challenge: null });
        return result;
      }, { admission: "reject" }),
      cancelChallenge: Frond.Driver.Action((ctx, { intentId }) => {
        ctx.setResult(current => current.challenge?.intentId === intentId ? { ...current, challenge: null } : current);
      }),
      reload: Frond.Driver.Action(async (ctx) => {
        const list = await readIntents(ctx.deps.api.result.client, ctx.args.accountId, ctx.signal);
        ctx.setResult(current => ({ ...current, ...list }));
      }, { admission: "join" }),
    },
  });
}

type DestinationsSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: RailArgs;
  readonly key: Frond.Key.Structure<RailArgs>;
  readonly deps: SessionDeps;
  readonly result: Page<Destination>;
  readonly actions: {
    /** Adds a recipient, or edits `id`, with the caller's idempotency key; then rereads the list. */
    readonly save: Frond.ActionContract<
      { readonly body: Record<string, unknown>; readonly key: string; readonly id?: string }, Destination>;
    /** Enables, disables or archives a recipient with the caller's idempotency key; then rereads the list. */
    readonly change: Frond.ActionContract<
      { readonly id: string; readonly action: "enable" | "disable" | "retire"; readonly key: string }, Destination>;
  };
}>;
const destinationsPath = ({ accountId, rail }: RailArgs) => `${walletPath(accountId)}/destinations?rail=${rail}`;
/** Saved withdrawal recipients of one account on one rail. */
export class WithdrawalDestinations extends Frond.NodeBase<DestinationsSpec> {
  static readonly spec = Frond.resourceSpec.async<DestinationsSpec>({
    tag: Frond.tag("wallet/withdrawal-destinations"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, rail: args.rail }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.getAll<Destination>(destinationsPath(ctx.args), ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.getAll<Destination>(destinationsPath(ctx.args), ctx.signal));
    }),
    actions: {
      save: Frond.Driver.Action(async (ctx, { body, key, id }) => {
        const { accountId, rail } = ctx.args;
        const client = ctx.deps.api.result.client;
        const saved = await client.send<Destination>(
          `${walletPath(accountId)}/destinations${id ? `/${id}/edit?rail=${rail}` : ""}`, body,
          { csrf: csrfOf(ctx.deps.session.result), key, signal: ctx.signal },
        );
        ctx.setResult(await client.getAll<Destination>(destinationsPath(ctx.args), ctx.signal));
        return saved;
      }),
      change: Frond.Driver.Action(async (ctx, { id, action, key }) => {
        const { accountId, rail } = ctx.args;
        const client = ctx.deps.api.result.client;
        const changed = await client.send<Destination>(
          `${walletPath(accountId)}/destinations/${id}/${action}?rail=${rail}`, {},
          { csrf: csrfOf(ctx.deps.session.result), key, signal: ctx.signal },
        );
        ctx.setResult(await client.getAll<Destination>(destinationsPath(ctx.args), ctx.signal));
        return changed;
      }),
    },
  });

  get active(): Destination[] {
    return this.result.items.filter((recipient) => recipient.rail_class === this.args.rail && recipient.status === "active");
  }
}

type OperationArgs = { readonly accountId: string; readonly family: string; readonly id: string };
type OperationSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: OperationArgs;
  readonly key: Frond.Key.Structure<OperationArgs>;
  readonly deps: SessionDeps;
  readonly result: OperationDetail;
  readonly actions: {
    /** Cancels the operation with the caller's idempotency key, then rereads it. */
    readonly cancel: Frond.ActionContract<{ readonly key: string }, void>;
    readonly reload: Frond.ActionContract<void, void>;
  };
}>;
const operationPath = ({ accountId, family, id }: OperationArgs) => `${walletPath(accountId)}/operations/${family}/${id}`;
/** One operation of one family, as its detail view and the post-confirmation check show it. */
export class OperationRecord extends Frond.NodeBase<OperationSpec> {
  static readonly spec = Frond.resourceSpec.async<OperationSpec>({
    tag: Frond.tag("wallet/operation"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, family: args.family, id: args.id }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) =>
      ctx.deps.api.result.client.get<OperationDetail>(operationPath(ctx.args), ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.get<OperationDetail>(operationPath(ctx.args), ctx.signal));
    }),
    actions: {
      cancel: Frond.Driver.Action(async (ctx, { key }) => {
        const client = ctx.deps.api.result.client;
        await client.send(`${operationPath(ctx.args)}/cancel`, {}, {
          csrf: csrfOf(ctx.deps.session.result), key, signal: ctx.signal,
        });
        ctx.setResult(await client.get<OperationDetail>(operationPath(ctx.args), ctx.signal));
      }),
      reload: Frond.Driver.Action(async (ctx) => {
        ctx.setResult(await ctx.deps.api.result.client.get<OperationDetail>(operationPath(ctx.args), ctx.signal));
      }, { admission: "join" }),
    },
  });

  /** Whether the customer can still cancel it. */
  get cancellable(): boolean {
    return this.args.family !== "deposits" &&
      ["requested", "pending_approval", "pending_admission", "pending_compliance"].includes(this.result.status);
  }
}
