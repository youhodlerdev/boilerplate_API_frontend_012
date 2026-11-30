import { pathToFileURL } from "node:url";
import type pg from "pg";
import {
  assertWalletDataVersion,
  createPool,
  WALLET_DATA_VERSION,
  WalletDataVersionError,
} from "./database.js";
export async function migrate(pool: pg.Pool) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(7281229)");
    await db.query(`CREATE TABLE IF NOT EXISTS session (sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamp(6) NOT NULL);
      CREATE INDEX IF NOT EXISTS session_expire_idx ON session(expire);
      CREATE TABLE IF NOT EXISTS wallet_auth (sid varchar PRIMARY KEY REFERENCES session(sid) ON DELETE CASCADE, payload jsonb NOT NULL);
      CREATE TABLE IF NOT EXISTS login_limits (key varchar PRIMARY KEY, count integer NOT NULL, expires timestamptz NOT NULL);
      CREATE TABLE IF NOT EXISTS wallet_intents (id uuid PRIMARY KEY, subject uuid NOT NULL, client_ref text NOT NULL, account_id uuid NOT NULL, family text NOT NULL, body jsonb NOT NULL, preview jsonb NOT NULL, expires timestamptz NOT NULL, attempted boolean NOT NULL DEFAULT false, result jsonb);`);
    await db.query(`CREATE TABLE IF NOT EXISTS sandbox_identity_users (
      subject uuid PRIMARY KEY, email text UNIQUE NOT NULL,
      password_hash text NOT NULL, credential_version uuid NOT NULL,
      active boolean NOT NULL DEFAULT true,
      CHECK (email = lower(email))
    );
    CREATE TABLE IF NOT EXISTS sandbox_identity_sessions (
      token_hash text PRIMARY KEY, id uuid UNIQUE NOT NULL,
      subject uuid NOT NULL REFERENCES sandbox_identity_users(subject) ON DELETE CASCADE,
      credential_version uuid NOT NULL, authenticated_at timestamptz NOT NULL,
      expires timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sandbox_identity_sessions_expire_idx ON sandbox_identity_sessions(expires);`);
    await db.query(`ALTER TABLE sandbox_identity_users
      ADD COLUMN IF NOT EXISTS totp_secret jsonb,
      ADD COLUMN IF NOT EXISTS totp_pending jsonb,
      ADD COLUMN IF NOT EXISTS totp_pending_expires timestamptz,
      ADD COLUMN IF NOT EXISTS totp_pending_session uuid,
      ADD COLUMN IF NOT EXISTS totp_last_counter bigint NOT NULL DEFAULT -1;
    ALTER TABLE sandbox_identity_sessions ADD COLUMN IF NOT EXISTS mfa_authenticated_at timestamptz;`);
    await db.query(`ALTER TABLE sandbox_identity_users ADD COLUMN IF NOT EXISTS username text;
      CREATE UNIQUE INDEX IF NOT EXISTS sandbox_identity_username_idx ON sandbox_identity_users(username);
      CREATE TABLE IF NOT EXISTS wallet_signups (
        subject uuid PRIMARY KEY REFERENCES sandbox_identity_users(subject),
        enterprise_ref text NOT NULL, issuer text NOT NULL, role_ref text NOT NULL,
        provisioner_id uuid NOT NULL, client_id uuid, actor_id uuid,
        completed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS wallet_signup_steps (
        subject uuid NOT NULL REFERENCES wallet_signups(subject), step text NOT NULL,
        idempotency_key uuid NOT NULL, path text NOT NULL, body jsonb NOT NULL,
        attempted boolean NOT NULL DEFAULT false, PRIMARY KEY(subject,step)
      );`);
    await db.query(`ALTER TABLE wallet_signups
      ALTER COLUMN role_ref DROP NOT NULL,
      ADD COLUMN IF NOT EXISTS registration_id uuid,
      ADD COLUMN IF NOT EXISTS role_assignment_id uuid,
      ADD COLUMN IF NOT EXISTS role_policy_pinned boolean NOT NULL DEFAULT false`);
    // Customers sign in by email; the name is only shown. Earlier usernames become display names.
    await db.query(`ALTER TABLE sandbox_identity_users ADD COLUMN IF NOT EXISTS display_name text;
      UPDATE sandbox_identity_users SET display_name=username WHERE display_name IS NULL AND username IS NOT NULL;`);
    await db.query(`CREATE TABLE IF NOT EXISTS wallet_verification_links (
      enterprise_ref text NOT NULL, client_ref text NOT NULL, issued_by uuid NOT NULL,
      attempt_id uuid NOT NULL, attempted_at timestamptz NOT NULL DEFAULT NOW(),
      encrypted_link text, expires_at timestamptz,
      CHECK ((encrypted_link IS NULL) = (expires_at IS NULL)),
      PRIMARY KEY (enterprise_ref, client_ref)
    )`);
    await db.query(`
      CREATE TABLE IF NOT EXISTS wallet_data_version (
        id integer PRIMARY KEY CHECK (id = 1),
        version integer NOT NULL CHECK (version > 0)
      )`);
    const { rowCount } = await db.query(
      "SELECT id FROM wallet_data_version WHERE id = 1",
    );
    if (rowCount) {
      await assertWalletDataVersion(db);
    } else {
      // ProjectSpodOne's previous schema stores email-only users and the same
      // session, signing-key and intent formats. The changes above are additive.
      await db.query(
        "INSERT INTO wallet_data_version (id, version) VALUES (1, $1)",
        [WALLET_DATA_VERSION],
      );
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required");
    process.exitCode = 1;
  } else {
    const pool = createPool(process.env.DATABASE_URL);
    try {
      await migrate(pool);
      console.log("Session migrations complete");
    } catch (error) {
      console.error(error instanceof WalletDataVersionError
        ? error.message
        : "Session migration failed");
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  }
}
