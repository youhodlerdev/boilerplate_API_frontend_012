import { linkOptions } from "@tanstack/react-router";
import { z } from "zod";

// Only wallet screens can be resumed after sign-in. The destination is kept in browser history state.
export function walletReturnPath(value: unknown) {
  if (typeof value !== "string") return "/";
  const path = value.split(/[?#]/, 1)[0];
  if (path === "/") return value;
  return /^\/(?:accounts(?:\/[\w-]+(?:\/assets\/[\w-]+)?)?|history|address-book|profile(?:\/(?:security|verification))?|settings)\/?$/.test(path) ? value : "/";
}

// A return path can carry a query string, so it is passed as `href`, which the router parses and prefers over `to`.
export function returnLink(value: unknown) {
  return { to: ".", href: walletReturnPath(value) } as const;
}

export const familyLabels = {
  deposits: "Deposits",
  withdrawals: "Withdrawals",
  conversions: "Conversions",
  "internal-transfers": "Transfers",
} as const satisfies Record<string, string>;
export type HistoryFamily = keyof typeof familyLabels;

// Query values are plain strings, as in `URLSearchParams`; anything malformed is dropped rather than failing the page.
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const text = (normalize: (value: string) => string) =>
  optional(z.string().transform((value) => normalize(value) || undefined));
const isoDate = optional(z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}));

export const historySearchSchema = z.object({
  account: text((value) => value),
  family: optional(z.enum(Object.keys(familyLabels) as [HistoryFamily, ...HistoryFamily[]])),
  asset: text((value) => value.slice(0, 16).toUpperCase()),
  status: text((value) => value.slice(0, 40)),
  operationId: text((value) => value.slice(0, 36).trim().toLowerCase()),
  start: isoDate,
  end: isoDate,
}).transform((search) => search.start && search.end && search.end < search.start ? { ...search, end: undefined } : search);
export type HistorySearch = z.output<typeof historySearchSchema>;

export const addressBookSearchSchema = z.object({
  account: text((value) => value),
  rail: optional(z.enum(["crypto", "fiat"])),
  asset: text((value) => value.slice(0, 16).toUpperCase()),
});

// The router keeps search values as strings so URLs stay exactly as `URLSearchParams` writes them.
export function parseSearch(search: string) {
  const values: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(search)) if (!Object.hasOwn(values, key)) values[key] = value;
  return values;
}

export function stringifySearch(search: Record<string, unknown>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function historyLink(account: string, { family, asset }: { family?: HistoryFamily; asset?: string } = {}) {
  return linkOptions({ to: "/history", search: { account, family, asset } });
}

export function accountPath(accountId: string, asset?: string) {
  const path = `/accounts/${encodeURIComponent(accountId)}`;
  return asset ? `${path}/assets/${encodeURIComponent(asset)}` : path;
}
