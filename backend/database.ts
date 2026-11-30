import pg from "pg";

export const WALLET_DATA_VERSION = 2;

export class WalletDataVersionError extends Error {}

export async function assertWalletDataVersion(db: pg.Pool | pg.PoolClient) {
  try {
    const { rows } = await db.query<{ version: number }>(
      "SELECT version FROM wallet_data_version WHERE id = 1",
    );
    const version = rows[0]?.version;
    if (version === WALLET_DATA_VERSION) return;
    if (version !== undefined) {
      throw new WalletDataVersionError(
        `Wallet database format ${version} is incompatible with required format ${WALLET_DATA_VERSION}. See docs/deployment.md.`,
      );
    }
  } catch (error) {
    if ((error as { code?: string } | null)?.code !== "42P01") throw error;
  }
  throw new WalletDataVersionError(
    "Wallet database format is not initialized. Run npm run db:migrate.",
  );
}

export function createPool(connectionString: string) {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 20_000,
  });
  pool.on("error", () => console.error("Session database connection failed"));
  return pool;
}
export async function databaseReady(pool?: pg.Pool) {
  if (!pool) return false;
  try {
    await pool.query("SELECT sid FROM session LIMIT 0");
    await pool.query("SELECT sid FROM wallet_auth LIMIT 0");
    await pool.query("SELECT key FROM login_limits LIMIT 0");
    return true;
  } catch {
    return false;
  }
}
