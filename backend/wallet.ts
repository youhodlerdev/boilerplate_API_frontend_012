import { Router } from "express";
import { randomUUID, createHash } from "node:crypto";
import type pg from "pg";
import { z } from "zod";
import { Auth, type AuthRecord } from "./auth.js";
import { ApiError } from "./errors.js";
import { uuid, pageToken, accessContext } from "./schemas.js";
import * as w from "./wallet-schemas.js";
import { marketChart } from "./market-chart.js";
import { requireAgreements } from "./agreements.js";

const unavailable = () =>
  new ApiError(
    409,
    "action_unavailable",
    "Action unavailable for this account",
  );
const accountRef = (id: string) => `client-accounts/${id}`;
type Intent = {
  id: string;
  subject: string;
  client_ref: string;
  account_id: string;
  family: string;
  body: Record<string, unknown>;
  preview: unknown;
  expires: Date;
  attempted: boolean;
  result: z.infer<typeof w.operation> | null;
};
const quoteSnapshotLifetime = 5 * 60_000;
type QuoteSnapshot = z.infer<typeof w.assetPrices> & { expires_at: number };

export function walletRouter(auth: Auth, pool: pg.Pool, localEdge = false) {
  const router = Router(),
    edge = auth.edge;
  const walletWrite = async (sid: string) => {
    const record = await auth.current(sid);
    await requireAgreements(edge, record, "wallet");
    return record;
  };
  const quoteSnapshots = new Map<string, { expiresAt: number; result: Promise<QuoteSnapshot> }>();
  const request = <T>(
    record: AuthRecord,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
    key?: string,
    method?: string,
    headers?: Record<string, string>,
  ) =>
    edge.http.request(path, schema, {
      token: record.accessToken,
      method: method ?? (body === undefined ? "GET" : "POST"),
      body,
      headers: { ...(key ? { "Idempotency-Key": key } : {}), ...headers },
    });
  const own = async (record: AuthRecord, id: string, active = false) => {
    const a = await edge.authorizeAccount(
      record.accessToken,
      record,
      uuid.parse(id),
    );
    if (active && a.status !== "active") throw unavailable();
    return a;
  };
  const query = (
    record: AuthRecord,
    id: string,
    rail: string,
    cursor?: string,
  ) =>
    new URLSearchParams({
      rail_class: rail,
      ...(rail === "crypto"
        ? { scope_ref: record.clientRef }
        : { account_ref: accountRef(id) }),
      ...(cursor ? { page_token: cursor } : {}),
    });
  // Fiat scope_ref identifies the pooled route owner, not the customer.
  // Authorize the account first; the public API scopes fiat access by account_ref.
  // Crypto address books instead belong directly to the verified Client scope.
  const dest = async (
    record: AuthRecord,
    id: string,
    rail: string,
    account: string,
  ) => {
    const item = await request(
      record,
      `/withdrawal-destinations/${uuid.parse(id)}?${query(record, account, rail)}`,
      w.destination,
    );
    if (
      item.id !== id ||
      item.rail_class !== rail ||
      (rail === "crypto" && item.scope_ref !== record.clientRef)
    )
      throw new ApiError(403, "access_denied", "Destination scope mismatch");
    return item;
  };
  const key = (record: AuthRecord, requestKey: unknown) =>
    createHash("sha256")
      .update(`${record.subject}:${uuid.parse(requestKey)}`)
      .digest("hex");
  const allPages = async <S extends z.ZodType>(
    record: AuthRecord,
    path: string,
    params: URLSearchParams,
    schema: S,
  ) => {
    const items: z.infer<S>[] = [],
      seen = new Set<string>();
    while (true) {
      const page = await request(record, `${path}?${params}`, w.page(schema));
      items.push(...page.items);
      const cursor = page.next_page_token;
      if (!cursor) return items;
      if (seen.has(cursor)) throw unavailable();
      seen.add(cursor);
      params.set("page_token", cursor);
    }
  };
  // Active network code → assets currently usable for a crypto withdrawal from the account.
  const availableWithdrawalAssets = async (record: AuthRecord, id: string) => {
    const networks = await allPages(record, "/available-crypto-networks", new URLSearchParams({
      direction: "withdrawal",
      account_ref: accountRef(id),
      page_size: "100",
    }), w.network);
    const result = new Map<string, Set<string>>();
    for (const network of networks.filter((item) => item.active)) {
      const assets = result.get(network.code) ?? new Set<string>();
      network.assets.forEach((asset) => assets.add(asset));
      result.set(network.code, assets);
    }
    return result;
  };
  type Routing = { asset: string; network: string };
  // A verified customer gets a deposit address for every crypto route the account can use now,
  // instead of an operator creating one per network. Only routes without any endpoint record are
  // requested: a failed or retired address is retried from the deposit form, never in a loop here.
  // The idempotency key is stable per route, so parallel tabs or retries never duplicate addresses.
  const ensureCryptoEndpoints = async (record: AuthRecord, id: string) => {
    const { status } = await edge.verification(record.accessToken, record);
    if (status !== "verified") return { verified: false, requested: [], failed: [] };
    const [networks, endpoints] = await Promise.all([
      allPages(record, "/available-crypto-networks", new URLSearchParams({
        direction: "deposit",
        account_ref: accountRef(id),
        page_size: "100",
      }), w.network),
      allPages(record, "/funding-endpoints", new URLSearchParams({
        account_ref: accountRef(id),
        rail_class: "crypto",
      }), w.endpoint),
    ]);
    if (endpoints.some((e) => e.account_ref !== accountRef(id))) throw unavailable();
    const routeKey = ({ asset, network }: Routing) => `${asset}|${network}`;
    const known = new Set(endpoints.flatMap((e) => {
      const asset = e.crypto_routing?.asset ?? e.asset, network = e.crypto_routing?.network ?? e.network;
      return asset && network ? [routeKey({ asset, network })] : [];
    }));
    const missing = [...new Map(networks.filter((n) => n.active).flatMap((n) =>
      n.assets.map((asset) => [routeKey({ asset, network: n.code }), { asset, network: n.code }] as const),
    )).values()].filter((routing) => !known.has(routeKey(routing)));
    const requested: Routing[] = [],
      failed: (Routing & { code: string })[] = [];
    // A few at a time: a new account can have a couple of dozen routes.
    for (let i = 0; i < missing.length; i += 4) {
      await Promise.all(missing.slice(i, i + 4).map(async (routing) => {
        const stable = createHash("sha256")
          .update(`${record.subject}:${id}:crypto:${routeKey(routing)}`)
          .digest("hex");
        try {
          await request(record, "/funding-endpoints", w.endpoint,
            { rail_class: "crypto", account_ref: accountRef(id), routing }, stable);
          requested.push(routing);
        } catch (error) {
          failed.push({ ...routing, code: error instanceof ApiError ? error.code : "upstream_unavailable" });
        }
      }));
    }
    return { verified: true, requested, failed };
  };
  const ensuring = new Map<string, ReturnType<typeof ensureCryptoEndpoints>>();
  router.get("/capabilities", async (req, res) => {
    const r = await auth.current(req.sessionID);
    const c = await request(r, "/me/capabilities", accessContext);
    if (c.subject !== r.subject || c.context !== r.clientRef)
      throw unavailable();
    res.json({ capabilities: c.capabilities });
  });
  router.get("/catalog/:kind", async (req, res) => {
    const r = await auth.current(req.sessionID),
      cursor = pageToken.parse(req.query.page_token),
      suffix = new URLSearchParams({
        active: "true",
        page_size: "100",
        ...(cursor ? { page_token: cursor } : {}),
      });
    if (req.params.kind === "networks")
      res.json(
        await request(r, `/crypto-networks?${suffix}`, w.page(w.network)),
      );
    else if (req.params.kind === "pairs")
      res.json(await request(r, `/conversion-pairs?${suffix}`, w.page(w.pair)));
    else if (req.params.kind === "fiat") {
      if (!localEdge) return res.json({ items: [], next_page_token: null });
      suffix.set("kind", "fiat");
      const page = await request(r, `/assets?${suffix}`, w.page(w.activeFiatAsset));
      res.json({ items: page.items.map(({ code }) => code), next_page_token: page.next_page_token });
    } else throw new ApiError(404, "not_found", "Not found");
  });
  const readChart = marketChart();
  // Signed-in customers only: the chart is public upstream, but the BFF is not an open proxy.
  router.get("/rates/chart", async (req, res) => {
    await auth.current(req.sessionID);
    res.json(await readChart(req.query));
  });
  router.get("/accounts/:id/prices", async (req, res) => {
    const r = await auth.current(req.sessionID);
    const id = uuid.parse(req.params.id);
    const quote = w.displayCurrency.parse(req.query.quote_asset);
    const requested = z.string().max(849).transform((input) => input.split(","))
      .pipe(z.array(w.asset).min(1).max(50)).parse(req.query.assets);
    await own(r, id);
    const assets = [...new Set(requested)].sort();
    const snapshotKey = JSON.stringify([r.subject, r.clientRef, id, quote, assets]);
    const now = Date.now();
    const current = quoteSnapshots.get(snapshotKey);
    if (current && now < current.expiresAt) {
      res.json(await current.result);
      return;
    }
    for (const [key, value] of quoteSnapshots) {
      if (value.expiresAt <= now) quoteSnapshots.delete(key);
    }
    if (quoteSnapshots.size >= 512) {
      const oldest = [...quoteSnapshots].find(([, value]) => Number.isFinite(value.expiresAt));
      if (oldest) quoteSnapshots.delete(oldest[0]);
    }
    const snapshot = { expiresAt: Infinity, result: loadSnapshot() };
    quoteSnapshots.set(snapshotKey, snapshot);
    try {
      const result = await snapshot.result;
      snapshot.expiresAt = result.expires_at;
      res.json(result);
    } catch (error) {
      quoteSnapshots.delete(snapshotKey);
      throw error;
    }
    async function readPrices(base: typeof quote, codes: string[]) {
      const query = new URLSearchParams({
        account_ref: accountRef(id),
        assets: codes.join(","),
        quote_asset: base,
      });
      const result = await request(r, `/prices/assets?${query}`, w.assetPrices);
      if (result.quote_asset !== base) throw unavailable();
      return result.prices.filter((row) => codes.includes(row.asset) && w.units(row.price) > 0n);
    }
    async function loadSnapshot(): Promise<QuoteSnapshot> {
      const bridge = quote === "EUR" ? "USD" : "EUR";
      const direct = await readPrices(quote, assets);
      const priced = new Set(direct.map(({ asset }) => asset));
      const missing = assets.filter((asset) => asset !== quote && asset !== bridge && !priced.has(asset));
      if (missing.length) {
        try {
          const [rates, exchange] = await Promise.all([
            readPrices(bridge, missing),
            priced.has(bridge) ? direct : readPrices(quote, [bridge]),
          ]);
          const exchangePrice = exchange.find(({ asset }) => asset === bridge)?.price;
          if (exchangePrice) {
            const scale = 10n ** 18n;
            const multiplier = w.units(exchangePrice);
            for (const row of rates) {
              const value = (w.units(row.price) * multiplier + scale / 2n) / scale;
              if (!value) continue;
              const price = `${value / scale}.${String(value % scale).padStart(18, "0")}`;
              direct.push({ asset: row.asset, price, change_24h: null });
            }
          }
        } catch (error) {
          // Preserve direct prices if the alternative pair is temporarily unavailable.
          if (!(error instanceof ApiError)) throw error;
        }
      }
      return { quote_asset: quote, prices: direct, expires_at: Date.now() + quoteSnapshotLifetime };
    }
  });
  router.get("/accounts/:id/readiness", async (req, res) => {
    const r = await auth.current(req.sessionID),
      id = uuid.parse(req.params.id);
    await own(r, id);
    const result = await request(
      r,
      `/funding-routes/readiness?account_ref=${accountRef(id)}`,
      w.readiness,
    );
    if (result.account_ref !== accountRef(id)) throw unavailable();
    res.json(result);
  });
  router.get("/accounts/:id/crypto-deposit-networks", async (req, res) => {
    const r = await auth.current(req.sessionID);
    const id = uuid.parse(req.params.id);
    const view = z.enum(["available", "eligible"]).default("available")
      .parse(req.query.view);
    const cursor = pageToken.parse(req.query.page_token);
    await own(r, id);
    const query = new URLSearchParams({
      direction: "deposit",
      page_size: "100",
      ...(view === "available"
        ? { account_ref: accountRef(id) }
        : { scope_ref: r.clientRef }),
      ...(cursor ? { page_token: cursor } : {}),
    });
    res.json(
      await request(r, `/${view}-crypto-networks?${query}`, w.page(w.network)),
    );
  });
  router.get("/accounts/:id/crypto-withdrawal-networks", async (req, res) => {
    const r = await auth.current(req.sessionID);
    const id = uuid.parse(req.params.id);
    const cursor = pageToken.parse(req.query.page_token);
    await own(r, id);
    const params = new URLSearchParams({
      direction: "withdrawal",
      scope_ref: r.clientRef,
      page_size: "100",
      ...(cursor ? { page_token: cursor } : {}),
    });
    const page = await request(r, `/eligible-crypto-networks?${params}`, w.page(w.network));
    // Eligible lists what the Client may use; available is what works for this account now.
    // Preview checks the same availability, so the form can disable networks that would fail.
    // An unreadable availability list leaves the field out: preview still enforces it.
    const available = await availableWithdrawalAssets(r, id).catch(() => null);
    res.json({
      ...page,
      items: page.items.map((network) => available ? {
        ...network,
        available_assets: network.assets.filter((asset) => available.get(network.code)?.has(asset)),
      } : network),
    });
  });
  router.get("/accounts/:id/fiat-deposit-instructions", async (req, res) => {
    const r = await auth.current(req.sessionID);
    const id = uuid.parse(req.params.id);
    const cursor = pageToken.parse(req.query.page_token);
    await own(r, id);
    const params = new URLSearchParams({ account_ref: accountRef(id), rail_class: "fiat" });
    if (cursor) params.set("page_token", cursor);
    const result = await request(r, `/deposit-instructions?${params}`, w.page(w.fiatDepositInstruction));
    if (result.items.some((item) => item.account_ref !== accountRef(id))) throw unavailable();
    res.json(result);
  });
  router.post("/accounts/:id/fiat-deposit-instructions", async (req, res) => {
    const r = await walletWrite(req.sessionID);
    const id = uuid.parse(req.params.id);
    await own(r, id, true);
    const routing = w.fiatDepositInstructionInput.parse(req.body);
    const result = await request(
      r, "/deposit-instructions", w.fiatDepositInstruction,
      { rail_class: "fiat", account_ref: accountRef(id), routing },
      key(r, req.get("idempotency-key")),
    );
    if (result.account_ref !== accountRef(id) || result.fiat_routing.asset !== routing.asset ||
        result.fiat_routing.fiat_rail !== routing.fiat_rail) throw unavailable();
    res.status(201).json(result);
  });
  router.get("/accounts/:id/withdrawal-assets", async (req, res) => {
    const r = await auth.current(req.sessionID);
    const id = uuid.parse(req.params.id);
    const rail = w.rail.parse(req.query.rail);
    const cursor = pageToken.parse(req.query.page_token);
    await own(r, id);
    const params = new URLSearchParams({
      scope_ref: r.clientRef,
      page_size: "100",
      ...(cursor ? { page_token: cursor } : {}),
    });
    if (rail === "crypto") {
      params.set("direction", "withdrawal");
      const page = await request(r, `/eligible-crypto-networks?${params}`, w.page(w.network));
      res.json({ ...page, items: page.items.filter((network) => network.active).flatMap((network) => network.assets) });
      return;
    }
    const method = z.object({ active: z.boolean(), currencies: z.array(w.asset) });
    const page = await request(r, `/eligible-payout-methods?${params}`, w.page(method));
    res.json({ ...page, items: page.items.filter((method) => method.active).flatMap((method) => method.currencies) });
  });
  router.get("/accounts/:id/fiat-payout-methods", async (req, res) => {
    const r = await auth.current(req.sessionID);
    const id = uuid.parse(req.params.id);
    const cursor = pageToken.parse(req.query.page_token);
    await own(r, id);
    const params = new URLSearchParams({
      scope_ref: r.clientRef,
      page_size: "100",
      ...(cursor ? { page_token: cursor } : {}),
    });
    const method = z.object({
      rail: w.fiatRail,
      display_name: z.string(),
      currencies: z.array(w.asset),
      active: z.boolean(),
    });
    const page = await request(r, `/eligible-payout-methods?${params}`, w.page(method));
    res.json({ ...page, items: page.items.filter((item) => item.active) });
  });
  router.get("/accounts/:id/endpoints", async (req, res) => {
    const r = await auth.current(req.sessionID),
      id = uuid.parse(req.params.id),
      rail = w.rail.parse(req.query.rail);
    await own(r, id);
    const q = new URLSearchParams({
      account_ref: accountRef(id),
      rail_class: rail,
      ...(req.query.page_token
        ? { page_token: pageToken.parse(req.query.page_token)! }
        : {}),
    });
    const result = await request(
      r,
      `/funding-endpoints?${q}`,
      w.page(w.endpoint),
    );
    if (result.items.some((e) => e.account_ref !== accountRef(id)))
      throw unavailable();
    res.json(result);
  });
  router.post("/accounts/:id/endpoints", async (req, res) => {
    const r = await walletWrite(req.sessionID),
      id = uuid.parse(req.params.id);
    await own(r, id, true);
    const body = w.endpointInput.parse(req.body);
    if (body.rail_class === "fiat" && body.routing.asset === "ARS" && body.routing.fiat_rail === "local_bank_transfer")
      await requireAgreements(edge, r, "cvu");
    res.json(
      await request(
        r,
        "/funding-endpoints",
        w.endpoint,
        { ...body, account_ref: accountRef(id) },
        key(r, req.get("idempotency-key")),
      ),
    );
  });
  router.post("/accounts/:id/endpoints/ensure", async (req, res) => {
    const r = await walletWrite(req.sessionID),
      id = uuid.parse(req.params.id);
    await own(r, id, true);
    const running = `${r.subject}:${id}`;
    let run = ensuring.get(running);
    if (!run) {
      run = ensureCryptoEndpoints(r, id).finally(() => ensuring.delete(running));
      ensuring.set(running, run);
    }
    res.json(await run);
  });
  router.get("/accounts/:id/destinations", async (req, res) => {
    const r = await auth.current(req.sessionID),
      id = uuid.parse(req.params.id),
      rail = w.rail.parse(req.query.rail);
    await own(r, id);
    const result = await request(
      r,
      `/withdrawal-destinations?${query(r, id, rail, pageToken.parse(req.query.page_token))}`,
      w.page(w.destination),
    );
    if (
      result.items.some(
        (d) =>
          d.rail_class !== rail ||
          (rail === "crypto" && d.scope_ref !== r.clientRef),
      )
    )
      throw unavailable();
    res.json(result);
  });
  router.post("/accounts/:id/destinations", async (req, res) => {
    const r = await walletWrite(req.sessionID),
      id = uuid.parse(req.params.id);
    await own(r, id, true);
    const body = w.destinationInput.parse(req.body);
    res.json(
      await request(
        r,
        "/withdrawal-destinations",
        w.destination,
        {
          ...body,
          ...(body.rail_class === "crypto"
            ? { scope_ref: r.clientRef }
            : { account_ref: accountRef(id) }),
        },
        key(r, req.get("idempotency-key")),
      ),
    );
  });
  router.post(
    "/accounts/:id/destinations/:destination/:action",
    async (req, res) => {
      const r = await walletWrite(req.sessionID),
        id = uuid.parse(req.params.id),
        rail = w.rail.parse(req.query.rail),
        action = z
          .enum(["enable", "disable", "retire", "edit"])
          .parse(req.params.action);
      await own(r, id, true);
      await dest(r, String(req.params.destination), rail, id);
      if (action === "edit") {
        const body = w.destinationInput.parse(req.body);
        if (body.rail_class !== rail) throw unavailable();
        res.json(
          await request(
            r,
            `/withdrawal-destinations/${req.params.destination}`,
            w.destination,
            {
              ...body,
              ...(rail === "fiat" ? { account_ref: accountRef(id) } : {}),
            },
            key(r, req.get("idempotency-key")),
            "PATCH",
          ),
        );
        return;
      }
      res.json(
        await request(
          r,
          `/withdrawal-destinations/${req.params.destination}/${action}?${query(r, id, rail)}`,
          w.destination,
          {},
          key(r, req.get("idempotency-key")),
        ),
      );
    },
  );
  router.post("/accounts/:id/preview", async (req, res) => {
    const r = await auth.current(req.sessionID),
      id = uuid.parse(req.params.id);
    await own(r, id, true);
    const input = w.command.parse(req.body),
      ref = accountRef(id);
    let family: string, body: Record<string, unknown>, preview: unknown;
    const balances = await edge.balances(r.accessToken, r, id),
      available =
        balances.items.find((b) => b.asset === input.amount.currency)
          ?.available ?? "0";
    if (w.units(input.amount.value) > w.units(available))
      throw new ApiError(
        422,
        "insufficient_funds",
        "Insufficient available funds",
      );
    if (input.kind === "convert") {
      if (input.to === input.amount.currency) throw unavailable();
      family = "conversions";
      body = {
        account_ref: ref,
        from_amount: input.amount,
        to_currency: input.to,
      };
      preview = await request(
        r,
        "/conversions/preview",
        w.conversionPreview,
        body,
      );
    } else {
      let service: string;
      let recipient: z.infer<typeof w.destination> | undefined;
      if (input.kind === "transfer") {
        if (input.target === id) throw unavailable();
        const target = await own(r, input.target, true);
        family = "internal-transfers";
        body = {
          source_ref: ref,
          target_ref: accountRef(target.id),
          amount: input.amount,
        };
        service = "internal_transfer";
      } else if ("inline_destination" in input) {
        const { network, address, memo } = input.inline_destination;
        const asset = input.amount.currency;
        const params = new URLSearchParams({
          direction: "withdrawal",
          account_ref: ref,
          asset,
          page_size: "100",
        });
        const seen = new Set<string>();
        while (true) {
          const page = await request(r, `/available-crypto-networks?${params}`, w.page(w.network));
          if (page.items.some((item) => item.active && item.code === network && item.assets.includes(asset))) break;
          const cursor = page.next_page_token;
          if (!cursor || seen.has(cursor)) throw unavailable();
          seen.add(cursor);
          params.set("page_token", cursor);
        }
        family = "withdrawals";
        service = "withdrawal_crypto";
        body = { account_ref: ref, rail: input.rail, amount: input.amount, network, destination: { address, memo } };
      } else {
        const d = await dest(r, input.destination, input.rail, id);
        recipient = d;
        if (
          d.status !== "active" ||
          (d.crypto_routing?.asset ?? d.fiat_routing?.currency) !==
            input.amount.currency
        )
          throw unavailable();
        family = "withdrawals";
        service = `withdrawal_${input.rail}`;
        body = {
          account_ref: ref,
          rail: input.rail,
          amount: input.amount,
          ...(input.rail === "crypto"
            ? { destination_id: d.id }
            : { withdrawal_destination_id: d.id }),
        };
      }
      const fee = await request(
        r,
        "/fee-previews",
        z.object({
          fee_preview: z.object({
            fee_summary: w.fees,
            binding: z.literal("non_binding"),
          }),
        }),
        {
          subject_ref: ref,
          operation_type: service,
          service_type: service,
          principal_amount: input.amount,
        },
      );
      preview = {
        amount: input.amount,
        fee_summary: fee.fee_preview.fee_summary,
        binding: false,
        ...(recipient ? { recipient } : {}),
      };
    }
    const intent = randomUUID(),
      expires = new Date(Date.now() + 5 * 60_000);
    await pool.query(
      "INSERT INTO wallet_intents(id,subject,client_ref,account_id,family,body,preview,expires) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [intent, r.subject, r.clientRef, id, family, body, preview, expires],
    );
    res.json({
      id: intent,
      expires: expires.toISOString(),
      command: input,
      preview,
    });
  });
  router.get("/accounts/:id/intents", async (req, res) => {
    const r = await auth.current(req.sessionID),
      id = uuid.parse(req.params.id);
    await own(r, id);
    const rows = (
      await pool.query<Intent>(
        "SELECT * FROM wallet_intents WHERE subject=$1 AND client_ref=$2 AND account_id=$3 AND attempted=true AND result IS NULL ORDER BY expires DESC LIMIT 20",
        [r.subject, r.clientRef, id],
      )
    ).rows;
    res.json({
      items: rows.map((i) => ({
        id: i.id,
        expires: i.expires,
        preview: i.preview,
        command:
          i.family === "internal-transfers"
            ? {
                kind: "transfer",
                amount: i.body.amount,
                target: String(i.body.target_ref).split("/")[1],
              }
            : i.family === "conversions"
              ? {
                  kind: "convert",
                  amount: i.body.from_amount,
                  to: i.body.to_currency,
                }
              : {
                  kind: "withdraw",
                  amount: i.body.amount,
                  rail: i.body.rail,
                  ...(i.body.destination
                    ? {
                        inline_destination: {
                          network: i.body.network,
                          ...w.cryptoWithdrawalAddress.parse(i.body.destination),
                        },
                      }
                    : { destination: i.body.destination_id ?? i.body.withdrawal_destination_id }),
                },
      })),
    });
  });
  router.post("/intents/:intent/confirm", async (req, res) => {
    const r = await walletWrite(req.sessionID),
      id = uuid.parse(req.params.intent),
      db = await pool.connect();
    try {
      await db.query("SELECT pg_advisory_lock(hashtextextended($1,0))", [id]);
      const intent = (
        await db.query<Intent>(
          "SELECT * FROM wallet_intents WHERE id=$1 AND subject=$2 AND client_ref=$3",
          [id, r.subject, r.clientRef],
        )
      ).rows[0];
      if (!intent)
        throw new ApiError(404, "resource_not_found", "Intent not found");
      await own(r, intent.account_id, true);
      if (intent.result) {
        res.json(intent.result);
        return;
      }
      if (!intent.attempted && intent.expires.getTime() < Date.now())
        throw new ApiError(409, "preview_expired", "Preview expired");
      if (intent.family === "internal-transfers")
        await own(r, String(intent.body.target_ref).split("/")[1], true);
      if (intent.family === "withdrawals" && !intent.body.destination) {
        const saved = z
          .object({ recipient: w.destination })
          .parse(intent.preview).recipient;
        const current = await dest(
          r,
          saved.id,
          saved.rail_class,
          intent.account_id,
        );
        if (
          current.status !== "active" ||
          JSON.stringify(current.crypto_routing ?? current.fiat_routing) !==
            JSON.stringify(saved.crypto_routing ?? saved.fiat_routing)
        )
          throw new ApiError(
            409,
            "recipient_changed",
            "Recipient details changed; create a new preview",
          );
      }
      let headers: Record<string, string> | undefined;
      if (intent.family !== "internal-transfers") {
        const action = await request(
          r,
          "/action-tokens",
          z.object({ token: z.string().min(1) }),
          {
            action:
              intent.family === "withdrawals"
                ? "withdrawal.create"
                : "conversion.create",
            command: intent.body,
          },
        );
        headers = { "X-Action-Token": action.token };
      }
      await db.query("UPDATE wallet_intents SET attempted=true WHERE id=$1", [
        id,
      ]);
      const result = await request(
        r,
        `/${intent.family}`,
        w.operation,
        intent.body,
        `wallet-${id}`,
        "POST",
        headers,
      );
      await db.query("UPDATE wallet_intents SET result=$2 WHERE id=$1", [
        id,
        result,
      ]);
      res.json(result);
    } finally {
      try {
        await db.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [
          id,
        ]);
      } finally {
        db.release();
      }
    }
  });
  router.get(
    "/accounts/:id/operations/:family/:operation",
    async (req, res) => {
      const r = await auth.current(req.sessionID),
        id = uuid.parse(req.params.id),
        family = z
          .enum([
            "withdrawals",
            "internal-transfers",
            "conversions",
            "deposits",
          ])
          .parse(req.params.family);
      await own(r, id);
      const result = await request(
        r,
        `/${family}/${uuid.parse(req.params.operation)}`,
        w.operation,
      );
      if (
        result.account_ref !== accountRef(id) &&
        result.family_params?.target_ref !== accountRef(id)
      )
        throw new ApiError(403, "access_denied", "Operation scope mismatch");
      res.json(result);
    },
  );
  router.post(
    "/accounts/:id/operations/:family/:operation/cancel",
    async (req, res) => {
      const r = await walletWrite(req.sessionID),
        id = uuid.parse(req.params.id),
        family = z
          .enum(["withdrawals", "internal-transfers", "conversions"])
          .parse(req.params.family);
      await own(r, id);
      const op = uuid.parse(req.params.operation),
        current = await request(r, `/${family}/${op}`, w.operation);
      if (
        current.account_ref !== accountRef(id) &&
        current.family_params?.source_ref !== accountRef(id)
      )
        throw new ApiError(403, "access_denied", "Operation scope mismatch");
      res.json(
        await request(
          r,
          `/${family}/${op}/cancel`,
          w.operation,
          {},
          key(r, req.get("idempotency-key")),
        ),
      );
    },
  );
  return router;
}
