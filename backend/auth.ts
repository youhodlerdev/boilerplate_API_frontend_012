import { randomBytes } from "node:crypto";
import type pg from "pg";
import type { Request } from "express";
import type { z } from "zod";
import type { Config } from "./config.js";
import { Edge, type Human } from "./edge.js";
import type { IdentityAdapter } from "./identity.js";
import { ApiError, expired } from "./errors.js";
import { csrf, regenerate, save } from "./sessions.js";
import type { tokenResponse } from "./schemas.js";

type Tokens = z.infer<typeof tokenResponse>;
export type AuthRecord = Human & {
  accessToken: string;
  accessExpires: number;
  refreshToken?: string;
  pendingNext?: string;
  identityToken: string;
  absoluteExpires: number;
  identityMode: Config["identityMode"];
  identityIssuer: string;
};
export class Auth {
  constructor(
    private pool: pg.Pool,
    readonly edge: Edge,
    readonly identity: IdentityAdapter,
    private config: Config,
  ) {}
  private registrationBinding(subject: string | undefined, db: pg.Pool | pg.PoolClient) {
    if (!subject || !this.config.audience) return undefined;
    return {
      enterprise: this.config.audience,
      findClient: async (actorId: string) => {
        const { rows } = await db.query<{client_id:string}>(
          `SELECT client_id FROM wallet_signups WHERE subject=$1 AND actor_id=$2 AND enterprise_ref=$3
           AND issuer=$4 AND completed AND role_ref IS NULL AND client_id IS NOT NULL`,
          [subject, actorId, this.config.audience, this.config.issuer]
        );
        return rows[0] ? `clients/${rows[0].client_id}` : null;
      }
    };
  }
  private async store(
    sid: string,
    record: AuthRecord,
    db: pg.Pool | pg.PoolClient = this.pool,
  ) {
    await db.query(
      "INSERT INTO wallet_auth (sid,payload) VALUES ($1,$2) ON CONFLICT (sid) DO UPDATE SET payload=excluded.payload",
      [sid, JSON.stringify(record)],
    );
  }
  async password(req: Request, email: string, password: string) {
    const token = await this.identity.password(email, password);
    try {
      try { await this.identity.whoami(token); }
      catch (error) {
        if (!(error instanceof ApiError) || error.code !== "mfa_required") throw error;
        await this.logout(req.sessionID);
        if (req.session.pendingMfa) await this.identity.logout(req.session.pendingMfa.token).catch(() => {});
        await regenerate(req);
        req.session.pendingMfa = { token, expires: Date.now() + 5 * 60_000 };
        const csrfToken = csrf(req); await save(req);
        return { state: "mfa_required", csrfToken };
      }
      return await this.finish(req, token);
    }
    catch (error) {
      await this.identity.logout(token).catch(() => {});
      throw error;
    }
  }
  async mfa(req: Request, code: string) {
    const pending = req.session.pendingMfa;
    if (!pending || pending.expires <= Date.now() || !this.identity.completeMfa) throw expired();
    const token = await this.identity.completeMfa(pending.token, code);
    delete req.session.pendingMfa;
    await save(req);
    try { return await this.finish(req, token); }
    catch (error) { await this.identity.logout(token).catch(() => {}); throw error; }
  }
  private async finish(req: Request, identityToken: string) {
    const identity = await this.identity.whoami(identityToken);
    const assertion = await this.identity.mint(identityToken);
    const tokens = await this.edge.exchange(
      assertion.subjectToken,
      this.config.audience!,
    );
    try {
      const human = await this.edge.human(tokens.access_token, undefined, this.registrationBinding(identity.subject, this.pool));
      const now = Date.now();
      const absoluteExpires = Math.min(
        Date.parse(identity.expires_at),
        now + (tokens.session_expires_in ?? 12 * 60 * 60) * 1000,
      );
      await this.logout(req.sessionID);
      await regenerate(req);
      const csrfToken = csrf(req);
      await save(req);
      await this.store(req.sessionID, {
        subject: human.subject,
        clientRef: human.clientRef,
        identityToken,
        identityMode: this.config.identityMode,
        identityIssuer: this.config.issuer!,
        absoluteExpires,
        accessToken: tokens.access_token,
        accessExpires: now + tokens.expires_in * 1000,
        refreshToken: tokens.refresh_token,
      });
      return { state: "authenticated", csrfToken };
    } catch (error) {
      if (tokens.refresh_token)
        await this.edge.revoke(tokens.refresh_token).catch(() => {});
      throw error;
    }
  }
  async locked<T>(sid: string, fn: (db: pg.PoolClient) => Promise<T>) {
    const db = await this.pool.connect();
    let locked = false;
    try {
      await db.query("SELECT pg_advisory_lock(hashtextextended($1, 0))", [sid]);
      locked = true;
      return await fn(db);
    } finally {
      try {
        if (locked)
          await db.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [
            sid,
          ]);
      } finally {
        db.release();
      }
    }
  }
  async current(sid: string) {
    const session = await this.currentForProfile(sid);
    if (session.profileOnly) throw new ApiError(403, "access_denied", "Account access is required");
    return session;
  }
  private async load(sid: string, db: pg.PoolClient) {
    const found = await db.query<{ payload: AuthRecord }>(
      "SELECT a.payload FROM wallet_auth a JOIN session s USING(sid) WHERE a.sid=$1 AND s.expire>NOW()", [sid],
    );
    const record = found.rows[0]?.payload;
    if (!record) throw expired();
    if (record.absoluteExpires <= Date.now()) {
      await db.query("DELETE FROM wallet_auth WHERE sid=$1", [sid]);
      throw expired();
    }
    return record;
  }
  async stepUp(sid: string, code: string) {
    const active = await this.current(sid);
    return this.locked(sid, async (db) => {
      const record = await this.load(sid, db);
      if (record.identityToken !== active.identityToken) throw expired();
      if (record.pendingNext)
        throw new ApiError(503, "service_unavailable", "Session renewal is in progress");
      if (!record.refreshToken || !this.identity.stepUpTotp)
        throw new ApiError(409, "mfa_method_unavailable", "Session promotion is unavailable");

      await this.identity.stepUpTotp(record.identityToken, code, db);
      const assertion = await this.identity.mint(record.identityToken, db);
      const next = `yhrt_${randomBytes(32).toString("base64url")}`;
      // A timeout can hide a successful rotation. Persist the pair before sending it.
      await this.store(sid, { ...record, pendingNext: next }, db);
      const tokens = await this.edge.exchange(assertion.subjectToken, this.config.audience!, {
        refresh_token: record.refreshToken, next_refresh_token: next,
      });
      if (!tokens.refresh_token || tokens.session_expires_in === undefined)
        throw new ApiError(502, "invalid_upstream_response", "Promotion did not return a successor");
      await this.edge.human(tokens.access_token, record);
      const now = Date.now();
      await this.store(sid, {
        ...record, pendingNext: undefined,
        accessToken: tokens.access_token, accessExpires: now + tokens.expires_in * 1000,
        refreshToken: tokens.refresh_token,
        absoluteExpires: Math.min(record.absoluteExpires, now + tokens.session_expires_in * 1000),
      }, db);
    });
  }
  async currentForProfile(sid: string) {
    return this.locked(sid, async (db) => {
      let record = await this.load(sid, db);
      try {
        if (record.identityMode !== this.config.identityMode ||
            record.identityIssuer !== this.config.issuer) throw expired();
        const identity = await this.identity.whoami(record.identityToken, db);
        const binding = this.registrationBinding(identity.subject, db);
        if (record.pendingNext || record.accessExpires <= Date.now() + 60_000) {
          // Both refresh requests and logout serialize across processes using Postgres.
          let tokens: Tokens;
          if (record.refreshToken) {
            record.pendingNext ??= `yhrt_${randomBytes(32).toString("base64url")}`;
            // Commit the pair BEFORE the network request. A lost response is recoverable.
            await this.store(sid, record, db);
            tokens = await this.edge.refresh(
              record.refreshToken,
              record.pendingNext,
            );
            if (!tokens.refresh_token)
              throw new ApiError(
                502,
                "invalid_upstream_response",
                "Refresh did not return a successor",
              );
          } else {
            const assertion = await this.identity.mint(record.identityToken, db);
            tokens = await this.edge.exchange(
              assertion.subjectToken,
              this.config.audience!,
            );
          }
          await this.edge.human(tokens.access_token, record, binding);
          record = {
            ...record,
            accessToken: tokens.access_token,
            accessExpires: Date.now() + tokens.expires_in * 1000,
            refreshToken: tokens.refresh_token,
            pendingNext: undefined,
            absoluteExpires: Math.min(
              record.absoluteExpires,
              Date.now() + (tokens.session_expires_in ?? 12 * 60 * 60) * 1000,
            ),
          };
          await this.store(sid, record, db);
        }
        const human = await this.edge.human(record.accessToken, record, binding);
        return { ...record, profileOnly: human.profileOnly, capabilities: human.capabilities, identityTraits: identity.identity.traits };
      } catch (error) {
        if (
          error instanceof ApiError &&
          [401, 403, 428].includes(error.status)
        ) {
          for (const token of new Set(
            [record.refreshToken, record.pendingNext].filter(
              (value): value is string => Boolean(value),
            ),
          )) {
            await this.edge.revoke(token).catch(() => {});
          }
          await db.query("DELETE FROM wallet_auth WHERE sid=$1", [sid]);
        }
        throw error;
      }
    });
  }
  async logout(sid: string) {
    return this.locked(sid, async (db) => {
      const found = await db.query<{ payload: AuthRecord }>(
        "SELECT payload FROM wallet_auth WHERE sid=$1",
        [sid],
      );
      const record = found.rows[0]?.payload;
      let revoked = true;
      if (record) {
        // Revoke both sides of an ambiguous rotation: only one may be current.
        for (const token of new Set(
          [record.refreshToken, record.pendingNext].filter((x): x is string =>
            Boolean(x),
          ),
        )) {
          await this.edge.revoke(token).catch(() => {
            revoked = false;
          });
        }
        await this.identity.logout(record.identityToken, db).catch(() => {
          revoked = false;
        });
      }
      await db.query("DELETE FROM wallet_auth WHERE sid=$1", [sid]);
      return revoked;
    });
  }
}
