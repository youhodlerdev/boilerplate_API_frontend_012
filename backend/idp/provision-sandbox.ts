import { readConfig } from "../config.js";
import { assertWalletDataVersion, createPool, WalletDataVersionError } from "../database.js";
import { provisionSandboxUsers } from "./sandbox-password.js";

let pool: ReturnType<typeof createPool> | undefined;
try {
  const config = readConfig();
  if (config.identityMode !== "sandbox_password" || !config.databaseUrl)
    throw new Error("Sandbox password mode is required");
  // Input comes from a protected file or pipe, never command arguments/logs.
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error("Input too large");
    chunks.push(Buffer.from(chunk));
  }
  pool = createPool(config.databaseUrl);
  await assertWalletDataVersion(pool);
  const result = await provisionSandboxUsers(pool, JSON.parse(Buffer.concat(chunks).toString()));
  console.log(`Provisioned ${result.length} sandbox identities. Existing identity sessions invalidated.`);
} catch (error) {
  console.error(error instanceof WalletDataVersionError
    ? error.message
    : "Sandbox identity provisioning failed. Check mode, database migrations and input; no credentials were logged.");
  process.exitCode = 1;
} finally { await pool?.end(); }
