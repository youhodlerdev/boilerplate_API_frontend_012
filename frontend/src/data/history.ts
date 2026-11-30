import * as Frond from "@frondruntime/core";
import type { Operation, Page } from "../api";
import { matchesHistory, type TransactionFilters } from "../HistoryFilters";
import { familyLabels } from "../walletNavigation";
import { SessionNode } from "./session";
import { WalletApi, type WalletClient } from "./transport";

// Transaction history pages. Every node depends on the session, so a new sign-in generation
// evicts it (see SessionBoundary) and cached history never crosses users or sign-outs.
const sessionDeps = () => ({
  api: Frond.dep(WalletApi, Frond.Args.none),
  session: Frond.dep(SessionNode, Frond.Args.none),
});
type SessionDeps = {
  readonly api: Frond.Dep<typeof WalletApi>;
  readonly session: Frond.Dep<typeof SessionNode>;
};

type PageArgs = {
  readonly accountId: string;
  readonly family: string;
  /** The service's page token; null for the newest page. */
  readonly cursor: string | null;
};
const pagePath = ({ accountId, family, cursor }: PageArgs) =>
  `/accounts/${encodeURIComponent(accountId)}/history?${new URLSearchParams({ family, ...(cursor ? { page_token: cursor } : {}) })}`;

type PageSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: PageArgs;
  readonly key: Frond.Key.Structure<PageArgs>;
  readonly deps: SessionDeps;
  readonly result: Page<Operation>;
}>;

/** One page of one transaction type on one account, as the service pages it. */
export class AccountHistoryPage extends Frond.NodeBase<PageSpec> {
  static readonly spec = Frond.resourceSpec.async<PageSpec>({
    tag: Frond.tag("wallet/account-history-page"),
    key: (args) => Frond.Key.structure({ accountId: args.accountId, family: args.family, cursor: args.cursor }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => ctx.deps.api.result.client.get<Page<Operation>>(pagePath(ctx.args), ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await ctx.deps.api.result.client.get<Page<Operation>>(pagePath(ctx.args), ctx.signal));
    }),
  });
}

/** A merged row: the operation plus the account and transaction type it was read from. */
export type HistoryEntry = Operation & { accountId: string; family: string };

/** Rows per merged page. */
export const combinedPageSize = 20;
/** With filters, a page stops after this many reads of one stream and offers to continue. */
const filteredReadsPerPage = 3;
/** Streams read at once. */
const parallelReads = 6;

/** One account's operations of one type: the unread rows of its current page and the next cursor. */
type Stream = {
  readonly family: string;
  readonly accountId: string;
  /** undefined before the first read, null after the last page. */
  readonly cursor: string | null | undefined;
  readonly previousCursors: readonly string[];
  readonly items: readonly Operation[];
};
/** Where the next merged page continues: node-private, never part of the public result. */
type Streams = { readonly streams: readonly Stream[]; readonly seen: ReadonlySet<string> };

type CombinedArgs = {
  /** The accounts to merge, in list order (ties between equal timestamps keep this order). */
  readonly accountIds: string[];
  /** One transaction type, or "all". */
  readonly family: string;
  /** Only matching rows are kept; null shows everything. */
  readonly filters: TransactionFilters | null;
};

const freshStreams = ({ accountIds, family }: CombinedArgs): Streams => ({
  streams: accountIds.flatMap((accountId) => (family === "all" ? Object.keys(familyLabels) : [family])
    .map((type) => ({ accountId, family: type, items: [], cursor: undefined, previousCursors: [] }))),
  seen: new Set(),
});

/**
 * The next merged page: the newest unread row across every stream, twenty at a time, each
 * operation once. Works on copies, so a failed or cancelled read leaves `from` untouched.
 */
async function readPage(client: WalletClient, from: Streams, filters: TransactionFilters | null, signal: AbortSignal) {
  const seen = new Set(from.seen);
  const streams = from.streams.map((stream) => ({ ...stream, items: stream.items.slice() }));
  const items: HistoryEntry[] = [];
  const reads = new Map<Stream, number>();
  const done = (next_page_token: string | null) => ({ next: { streams, seen }, page: { items, next_page_token } });

  while (true) {
    const pending = streams.filter((stream) => !stream.items.length && stream.cursor !== null);
    if (filters && (items.length === combinedPageSize || pending.some((stream) => (reads.get(stream) ?? 0) >= filteredReadsPerPage))) {
      return done(streams.some(({ cursor, items }) => cursor !== null || items.length) ? "more" : null);
    }
    for (let index = 0; index < pending.length; index += parallelReads) {
      await Promise.all(pending.slice(index, index + parallelReads).map(async (stream) => {
        const query = new URLSearchParams({ family: stream.family });
        if (stream.cursor) query.set("page_token", stream.cursor);
        const data = await client.get<Page<Operation>>(`/accounts/${stream.accountId}/history?${query}`, signal);
        if (filters) reads.set(stream, (reads.get(stream) ?? 0) + 1);
        const next = data.next_page_token ?? null;
        if (next && (next === stream.cursor || stream.previousCursors.includes(next))) {
          throw new Error("Repeated transaction history cursor");
        }
        if (stream.cursor) stream.previousCursors = [...stream.previousCursors, stream.cursor];
        stream.cursor = next;
        stream.items = data.items;
      }));
    }
    if (pending.some((stream) => !stream.items.length && stream.cursor !== null)) continue;

    const newest = streams.filter((stream) => stream.items.length).sort((left, right) => {
      const a = left.items[0], b = right.items[0];
      return Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id);
    })[0];
    if (!newest) return done(null);
    const operation = newest.items[0];
    const operationKey = `${newest.family}/${operation.id}`;
    if (seen.has(operationKey) || (filters && !matchesHistory(operation, filters))) {
      newest.items.shift();
      continue;
    }
    if (items.length === combinedPageSize) return done("more");
    newest.items.shift();
    seen.add(operationKey);
    items.push({ ...operation, accountId: newest.accountId, family: newest.family });
  }
}

/** The newest merged page, read from fresh streams. */
async function firstPage(client: WalletClient, args: CombinedArgs, signal: AbortSignal) {
  const { next, page } = await readPage(client, freshStreams(args), args.filters, signal);
  return Frond.withInternal<CombinedState, Streams>({ pages: [page] }, next);
}

type CombinedState = {
  /** Merged pages read so far, newest first; a page's token is "more" while older rows remain. */
  readonly pages: readonly Page<HistoryEntry>[];
};

type CombinedSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: CombinedArgs;
  readonly key: Frond.Key.Structure<CombinedArgs>;
  readonly deps: SessionDeps;
  readonly result: Frond.WithInternal<CombinedState, Streams>;
  readonly actions: {
    /** Reads merged pages up to `index` (or until history ends); earlier pages are kept as they are. */
    readonly loadPage: Frond.ActionContract<number, void>;
  };
}>;

/**
 * History across several accounts and transaction types, merged newest first and optionally
 * filtered. Pages are read on demand and kept, so paging back never re-reads; refreshing starts
 * over from the newest page.
 */
export class CombinedHistory extends Frond.NodeBase<CombinedSpec> {
  static readonly spec = Frond.resourceSpec.async<CombinedSpec>({
    tag: Frond.tag("wallet/combined-history"),
    key: (args) => Frond.Key.structure({ accountIds: args.accountIds, family: args.family, filters: args.filters }),
    dependencies: Frond.dependencies(sessionDeps),
    acquire: Frond.Driver.Acquire(async (ctx) => firstPage(ctx.deps.api.result.client, ctx.args, ctx.signal)),
    refresh: Frond.Driver.Refresh(async (ctx) => {
      ctx.setResult(await firstPage(ctx.deps.api.result.client, ctx.args, ctx.signal));
    }),
    actions: {
      loadPage: Frond.Driver.Action(async (ctx, index) => {
        const current = ctx.node.result;
        const pages = [...current.pages];
        let streams = Frond.internalOf(current);
        while (!pages[index] && pages.at(-1)?.next_page_token) {
          const { next, page } = await readPage(ctx.deps.api.result.client, streams, ctx.args.filters, ctx.signal);
          streams = next;
          pages.push(page);
        }
        if (pages.length > current.pages.length) ctx.setResult(Frond.withInternal<CombinedState, Streams>({ pages }, streams));
      }, { admission: "join", admissionKey: (index) => index }),
    },
  });

  /** A page read so far, or undefined while it still has to be loaded. */
  page(index: number): Page<HistoryEntry> | undefined {
    return this.result.pages[index];
  }
}
