import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { SignJWT } from "jose";
import express from "express";
import type pg from "pg";
import { z } from "zod";
import type { IdentityAdapter } from "../identity.js";
import { ApiError, expired } from "../errors.js";
import QRCode from "qrcode";
import { encryptFactor, decryptFactor, newTotp, verifyTotp, type EncryptedFactor } from "./totp.js";
import type { SigningKey } from "./keys.js";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const normalizeEmail = (email: string) => email.trim().toLowerCase();
const invalidCredentials = () => new ApiError(401, "invalid_credentials", "Check your credentials or sign in again");
let activeDerivations = 0;
const derive = (password: string, salt: Buffer): Promise<Buffer> => new Promise((resolve, reject) => {
  if (activeDerivations >= 2) {
    reject(new ApiError(429, "rate_limited", "Try again later")); return;
  }
  activeDerivations++;
  scrypt(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
    (error, key) => { activeDerivations--; error ? reject(error) : resolve(key); });
});
const dummyHash = `scrypt-v1$${Buffer.alloc(16).toString("hex")}$${Buffer.alloc(32).toString("hex")}`;
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt-v1$${salt.toString("hex")}$${key.toString("hex")}`;
}
export async function verifyPassword(password: string, encoded: string) {
  const match = /^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(encoded);
  if (!match) return false;
  const actual = await derive(password, Buffer.from(match[1], "hex"));
  return timingSafeEqual(actual, Buffer.from(match[2], "hex"));
}

export const sandboxUserInput = z.object({
  subject: z.uuid(), email: z.email().max(254).transform(normalizeEmail),
  password: z.string().min(8).max(1024), active: z.boolean().default(true),
}).strict();

// Operator-only function, never mounted as an HTTP route. New versions invalidate
// old identity sessions, including a login racing a password reset.
export async function provisionSandboxUsers(pool: pg.Pool, input: unknown) {
  const users = z.array(sandboxUserInput).min(1).max(20).parse(input);
  if (new Set(users.map(x => x.subject)).size !== users.length ||
      new Set(users.map(x => x.email)).size !== users.length)
    throw new Error("Duplicate subject or email");
  const prepared = [];
  for (const user of users) prepared.push({ ...user, hash: await hashPassword(user.password) });
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const user of prepared) {
      await db.query(`INSERT INTO sandbox_identity_users(subject,email,password_hash,credential_version,active)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(subject) DO UPDATE SET
        email=excluded.email,password_hash=excluded.password_hash,
        credential_version=excluded.credential_version,active=excluded.active,totp_pending=NULL,totp_pending_expires=NULL,totp_pending_session=NULL`,
        [user.subject, user.email, user.hash, randomUUID(), user.active]);
      await db.query("DELETE FROM sandbox_identity_sessions WHERE subject=$1", [user.subject]);
    }
    await db.query("COMMIT");
    return users.map(({ subject, email }) => ({ subject, email }));
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally { db.release(); }
}

type SessionRow = { id: string; subject: string; email: string; display_name: string | null; authenticated_at: Date; expires: Date;
  mfa_authenticated_at: Date | null; totp_secret: EncryptedFactor | null; totp_pending: EncryptedFactor | null;
  totp_pending_expires: Date | null; totp_pending_session: string | null; totp_last_counter: string;
  credential_version: string; password_hash: string;
};
export class SandboxPasswordIdentity implements IdentityAdapter {
  constructor(private pool: pg.Pool, readonly issuer: string, readonly audience: string, private key: SigningKey, private factorSecret: string) {}
  jwks() { return { keys: [this.key.publicJwk] }; }
  discovery() {
    return { issuer: this.issuer, jwks_uri: `${this.issuer}/jwks`,
      subject_types_supported: ["public"], id_token_signing_alg_values_supported: ["RS256"],
      response_types_supported: [], grant_types_supported: [] };
  }
  async password(email: string, password: string) {
    if (password.length > 1024 || !password.length || email.length > 254) throw invalidCredentials();
    email = normalizeEmail(email);
    // Shared across instances and IP addresses. The outer BFF limiter also caps IPs.
    await this.pool.query("DELETE FROM login_limits WHERE expires<NOW()");
    const limit = await this.pool.query<{ count: number }>(`INSERT INTO login_limits(key,count,expires)
      VALUES($1,1,NOW()+interval '15 minutes') ON CONFLICT(key)
      DO UPDATE SET count=login_limits.count+1 RETURNING count`, [hashToken(`sandbox-email:${email}`)]);
    if (limit.rows[0].count > 15) throw new ApiError(429, "rate_limited", "Try again later");
    const result = await this.pool.query<{ subject: string; password_hash: string; credential_version: string; active: boolean }>(
      "SELECT subject,password_hash,credential_version,active FROM sandbox_identity_users WHERE email=$1", [email]);
    const user = result.rows[0];
    const valid = await verifyPassword(password, user?.password_hash ?? dummyHash);
    if (!valid || !user?.active) throw invalidCredentials();
    const token = `sip_${randomBytes(32).toString("base64url")}`;
    await this.pool.query("DELETE FROM sandbox_identity_sessions WHERE expires<=NOW()");
    const inserted = await this.pool.query(`INSERT INTO sandbox_identity_sessions
      (token_hash,id,subject,credential_version,authenticated_at,expires)
      SELECT $1,$2,subject,credential_version,NOW(),NOW()+CASE WHEN totp_secret IS NULL THEN interval '12 hours' ELSE interval '5 minutes' END
      FROM sandbox_identity_users WHERE subject=$3 AND credential_version=$4 AND active=true`,
      [hashToken(token), randomUUID(), user.subject, user.credential_version]);
    if (inserted.rowCount !== 1) throw invalidCredentials();
    return token;
  }
  private async session(token: string, db: pg.Pool | pg.PoolClient = this.pool, lock = false) {
    if (!/^sip_[A-Za-z0-9_-]{43}$/.test(token)) throw expired();
    const result = await db.query<SessionRow>(`SELECT s.id,s.subject,u.email,u.display_name,s.authenticated_at,s.expires,s.mfa_authenticated_at,
      u.totp_secret,u.totp_pending,u.totp_pending_expires,u.totp_pending_session,u.totp_last_counter,u.credential_version,u.password_hash
      FROM sandbox_identity_sessions s JOIN sandbox_identity_users u ON s.subject=u.subject
      WHERE s.token_hash=$1 AND s.expires>NOW() AND u.active=true
      AND s.credential_version=u.credential_version ${lock ? "FOR UPDATE OF u,s" : ""}`, [hashToken(token)]);
    if (!result.rows[0]) throw expired();
    return result.rows[0];
  }
  private requireAssurance(session: SessionRow) {
    if (session.totp_secret && !session.mfa_authenticated_at)
      throw new ApiError(428, "mfa_required", "MFA is required");
  }
  async whoami(token: string, db?: pg.PoolClient) {
    const session = await this.session(token, db);
    this.requireAssurance(session);
    return { active: true as const, id: session.id, subject: session.subject, expires_at: session.expires.toISOString(),
      identity: { traits: { email: session.email, name: session.display_name } } };
  }
  async mint(token: string, db?: pg.PoolClient) {
    const session = await this.session(token, db);
    this.requireAssurance(session);
    const now = Math.floor(Date.now() / 1000);
    const expires = Math.min(now + 300, Math.floor(session.expires.getTime() / 1000));
    const subjectToken = await new SignJWT({ sid: session.id, email: session.email,
      email_verified: false,
      amr: session.mfa_authenticated_at ? ["pwd", "otp", "mfa"] : ["pwd"],
      acr: `urn:b2b2x-client:acr:${session.mfa_authenticated_at ? "mfa" : "mfa-if-enrolled"}`,
      auth_time: session.mfa_authenticated_at ? Math.floor(session.mfa_authenticated_at.getTime() / 1000) : now })
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: this.key.publicJwk.kid })
      .setIssuer(this.issuer).setAudience(this.audience).setSubject(session.subject)
      .setIssuedAt(now).setNotBefore(now).setExpirationTime(expires).setJti(randomUUID())
      .sign(this.key.privateKey);
    return { subjectToken, subjectTokenType: "urn:ietf:params:oauth:token-type:id_token" as const,
      expiresAt: new Date(expires * 1000).toISOString() };
  }
  private async factorLimit(subject: string, db: pg.Pool | pg.PoolClient = this.pool) {
    await db.query("DELETE FROM login_limits WHERE expires<NOW()");
    const limit = await db.query<{count: number}>(`INSERT INTO login_limits(key,count,expires)
      VALUES($1,1,NOW()+interval '15 minutes') ON CONFLICT(key)
      DO UPDATE SET count=login_limits.count+1 RETURNING count`, [hashToken(`sandbox-factor:${subject}`)]);
    if (limit.rows[0].count > 10) throw new ApiError(429, "rate_limited", "Try again later");
  }
  private async factorTransaction<T>(token: string, fn: (db: pg.PoolClient, session: SessionRow) => Promise<T>) {
    const initial = await this.session(token);
    await this.factorLimit(initial.subject);
    const db = await this.pool.connect();
    try {
      await db.query("BEGIN");
      const session = await this.session(token, db, true);
      const result = await fn(db, session);
      await db.query("COMMIT");
      return result;
    } catch (error) { await db.query("ROLLBACK"); throw error; }
    finally { db.release(); }
  }
  async completeMfa(token: string, code: string) {
    return this.factorTransaction(token, async (db, session) => {
      if (!session.totp_secret || session.mfa_authenticated_at) throw expired();
      const counter = verifyTotp(decryptFactor(session.totp_secret, this.factorSecret, session.subject), code, Number(session.totp_last_counter));
      await db.query("UPDATE sandbox_identity_users SET totp_last_counter=$2 WHERE subject=$1", [session.subject, counter]);
      const next = `sip_${randomBytes(32).toString("base64url")}`;
      await db.query(`UPDATE sandbox_identity_sessions SET token_hash=$2,mfa_authenticated_at=NOW(),
        expires=authenticated_at+interval '12 hours' WHERE token_hash=$1`, [hashToken(token), hashToken(next)]);
      return next;
    });
  }
  async stepUpTotp(token: string, code: string, db: pg.PoolClient) {
    const initial = await this.session(token, db);
    await this.factorLimit(initial.subject, db);
    await db.query("BEGIN");
    try {
      const session = await this.session(token, db, true);
      this.requireAssurance(session);
      if (!session.totp_secret)
        throw new ApiError(409, "mfa_method_unavailable", "Set up an authenticator before confirming this operation");
      const seed = decryptFactor(session.totp_secret, this.factorSecret, session.subject);
      const counter = verifyTotp(seed, code, Number(session.totp_last_counter));
      await db.query("UPDATE sandbox_identity_users SET totp_last_counter=$2 WHERE subject=$1", [session.subject, counter]);
      await db.query("UPDATE sandbox_identity_sessions SET mfa_authenticated_at=NOW() WHERE token_hash=$1", [hashToken(token)]);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  }
  async factorStatus(token: string) {
    const session = await this.session(token); this.requireAssurance(session);
    return { enabled: Boolean(session.totp_secret) };
  }
  async prepareTotp(token: string, password: string) {
    return this.factorTransaction(token, async (db, session) => {
      this.requireAssurance(session);
      if (session.totp_secret) throw new ApiError(409, "mfa_already_enabled", "Authenticator is already enabled");
      if (!await verifyPassword(password, session.password_hash)) throw invalidCredentials();
      const otp = newTotp(session.email), seed = otp.secret.base32;
      await db.query(`UPDATE sandbox_identity_users SET totp_pending=$2,totp_pending_session=$3,
        totp_pending_expires=NOW()+interval '10 minutes' WHERE subject=$1`,
        [session.subject, encryptFactor(seed, this.factorSecret, session.subject), session.id]);
      return { secret: seed, qr: await QRCode.toDataURL(otp.toString(), { width: 240, margin: 2 }), expiresIn: 600 };
    });
  }
  async enableTotp(token: string, code: string) {
    return this.factorTransaction(token, async (db, session) => {
      this.requireAssurance(session);
      if (session.totp_secret || !session.totp_pending || !session.totp_pending_expires ||
          session.totp_pending_expires.getTime() <= Date.now() || session.totp_pending_session !== session.id)
        throw new ApiError(400, "mfa_setup_expired", "Start authenticator setup again");
      const counter = verifyTotp(decryptFactor(session.totp_pending, this.factorSecret, session.subject), code, -1);
      await db.query(`UPDATE sandbox_identity_users SET totp_secret=totp_pending,totp_pending=NULL,
        totp_pending_expires=NULL,totp_pending_session=NULL,totp_last_counter=$2,credential_version=$3 WHERE subject=$1`,
        [session.subject, counter, randomUUID()]);
      await db.query("DELETE FROM sandbox_identity_sessions WHERE subject=$1", [session.subject]);
    });
  }
  async disableTotp(token: string, password: string, code: string) {
    return this.factorTransaction(token, async (db, session) => {
      this.requireAssurance(session);
      if (!session.totp_secret || !await verifyPassword(password, session.password_hash)) throw invalidCredentials();
      verifyTotp(decryptFactor(session.totp_secret, this.factorSecret, session.subject), code, Number(session.totp_last_counter));
      await db.query(`UPDATE sandbox_identity_users SET totp_secret=NULL,totp_pending=NULL,
        totp_pending_expires=NULL,totp_pending_session=NULL,totp_last_counter=-1,credential_version=$2 WHERE subject=$1`,
        [session.subject, randomUUID()]);
      await db.query("DELETE FROM sandbox_identity_sessions WHERE subject=$1", [session.subject]);
    });
  }
  async logout(token: string, db: pg.Pool | pg.PoolClient = this.pool) {
    await db.query("DELETE FROM sandbox_identity_sessions WHERE token_hash=$1", [hashToken(token)]);
  }
}

export function sandboxIdentityRouter(identity: SandboxPasswordIdentity) {
  const router = express.Router();
  router.use((req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "GET" || !["/jwks", "/.well-known/openid-configuration"].includes(req.url)) {
      res.status(404).json({ code: "not_found" }); return;
    }
    res.set("Cache-Control", "public,max-age=60")
      .json(req.url === "/jwks" ? identity.jwks() : identity.discovery());
  });
  return router;
}
