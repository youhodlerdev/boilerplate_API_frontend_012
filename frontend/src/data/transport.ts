import * as Frond from "@frondruntime/core";
import { api, type Page } from "../api";

// Leaf: the wallet BFF over HTTP. Every wallet node reaches the network through this client,
// so nodes stay sealed and tests stub one dependency instead of the global fetch.

export type SendOptions = {
  readonly csrf: string | undefined;
  readonly key?: string | undefined;
  readonly signal: AbortSignal;
};

export type WalletClient = {
  /** One GET of a BFF path under /api. */
  readonly get: <T>(path: string, signal: AbortSignal) => Promise<T>;
  /** Every page of a paginated list, as one page without a cursor. */
  readonly getAll: <T>(path: string, signal: AbortSignal) => Promise<Page<T>>;
  /** A POST with the session's CSRF token and, for create requests, the caller's idempotency key. */
  readonly send: <T>(path: string, body: unknown, options: SendOptions) => Promise<T>;
};

async function getAll<T>(path: string, signal: AbortSignal): Promise<Page<T>> {
  const first = await api<Page<T>>(path, { signal });
  const items = [...first.items];
  let cursor = first.next_page_token;
  const seen = new Set<string>();
  while (cursor) {
    if (seen.has(cursor)) throw new Error("Repeated page cursor");
    seen.add(cursor);
    const separator = path.includes("?") ? "&" : "?";
    const next = await api<Page<T>>(`${path}${separator}page_token=${encodeURIComponent(cursor)}`, { signal });
    items.push(...next.items);
    cursor = next.next_page_token;
  }
  return { ...first, items, next_page_token: null };
}

const client: WalletClient = Object.freeze({
  get: <T>(path: string, signal: AbortSignal) => api<T>(path, { signal }),
  getAll,
  send: <T>(path: string, body: unknown, { csrf, key, signal }: SendOptions) =>
    api<T>(path, { body, csrf, key, signal }),
});

type WalletApiSpec = Frond.NodeSpec<{
  readonly mode: "async";
  readonly args: Frond.Args.None;
  readonly key: Frond.Key.Singleton;
  readonly result: { readonly client: WalletClient };
}>;

export class WalletApi extends Frond.NodeBase<WalletApiSpec> {
  static readonly spec = Frond.serviceSpec.async<WalletApiSpec>({
    tag: Frond.tag("wallet/api"),
    key: () => Frond.Key.singleton(),
    acquire: Frond.Driver.Acquire(async () => ({ client })),
  });
}
