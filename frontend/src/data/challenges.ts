import * as Frond from "@frondruntime/core";
import { ignoreGraphFailure } from "../reporting";
import {
  agreementsChallenge, type AgreementAcceptance, type AgreementsChallenge,
} from "../../../shared/challenges";
import { csrfOf, SessionNode } from "./session";
import { listenAgreementRefresh } from "./sessionEvents";
import { WalletApi, type WalletClient } from "./transport";

export type AgreementScope = "wallet" | "cvu";
type AgreementArgs = { readonly scope: AgreementScope; readonly locale: string };
type AgreementSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: AgreementArgs;
  readonly key: Frond.Key.Structure<AgreementArgs>;
  readonly deps: { readonly api: Frond.Dep<typeof WalletApi>; readonly session: Frond.Dep<typeof SessionNode> };
  readonly result: AgreementsChallenge;
  readonly actions: {
    readonly accept: Frond.ActionContract<AgreementAcceptance, void>;
    readonly recheck: Frond.ActionContract<void, void>;
  };
}>;

const agreementQuery = ({ scope, locale }: AgreementArgs) => new URLSearchParams({ scope, locale });
const read = async (client: WalletClient, args: AgreementArgs, signal: AbortSignal) =>
  agreementsChallenge.parse(await client.get<unknown>(`/agreements?${agreementQuery(args)}`, signal));

export class WalletAgreements extends Frond.NodeBase<AgreementSpec> {
  static readonly spec = Frond.resourceSpec.async<AgreementSpec>({
    tag: Frond.tag("wallet/agreements"),
    key: ({ scope, locale }) => Frond.Key.structure({ scope, locale }),
    dependencies: Frond.dependencies(() => ({
      api: Frond.dep(WalletApi, Frond.Args.none), session: Frond.dep(SessionNode, Frond.Args.none),
    })),
    acquire: Frond.Driver.Acquire((ctx) => read(ctx.deps.api.result.client, ctx.args, ctx.signal)),
    live: Frond.Driver.Live({
      start: (ctx) => listenAgreementRefresh(() => void ctx.node.actions.recheck().catch(ignoreGraphFailure), ctx.node.args.scope),
      // The resource does not depend on who observes it: a new reader keeps it running.
      update: () => undefined,
      stop: (_ctx, unsubscribe: () => void) => unsubscribe(),
    }),
    actions: {
      accept: Frond.Driver.Action(async (ctx, input) => {
        const current = ctx.node.result;
        if (current.type !== "terms_and_conditions" || current.document.code !== input.document.code ||
            current.document.version !== input.document.version || current.document.locale !== input.locale) return;
        const response = await ctx.deps.api.result.client.send<unknown>(`/agreements/accept?${agreementQuery(ctx.args)}`, input, {
          csrf: csrfOf(ctx.deps.session.result), signal: ctx.signal,
        });
        ctx.setResult(agreementsChallenge.parse(response));
      }, { admission: "reject" }),
      recheck: Frond.Driver.Action(async (ctx) => {
        ctx.setResult(await read(ctx.deps.api.result.client, ctx.args, ctx.signal));
      }, { admission: "join" }),
    },
  });
}
