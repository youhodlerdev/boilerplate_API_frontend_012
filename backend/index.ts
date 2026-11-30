import { readConfig } from "./config.js";
import { assertWalletDataVersion, createPool } from "./database.js";
import { createApp } from "./app.js";

import { loadSigningKey } from "./idp/keys.js";
import { SandboxPasswordIdentity } from "./idp/sandbox-password.js";

const config = readConfig();
const pool = config.databaseUrl ? createPool(config.databaseUrl) : undefined;
if (pool) await assertWalletDataVersion(pool);
const sandboxIdentity = config.issuer && config.identityKeySecret && pool
  ? new SandboxPasswordIdentity(pool!, config.issuer!, config.identityClientId,
      await loadSigningKey(pool!, config.identityKeySecret!), config.identityKeySecret!) : undefined;
const { app, close } = createApp(config, pool, { sandboxIdentity });
const server = app.listen(config.port, process.env.HOST || "0.0.0.0", () =>
  console.log(
    `MoliPagos wallet: http://localhost:${config.port} (${config.enabled ? "live integration configured" : "integration disabled"})`,
  ),
);
let stopping=false;
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.once(signal, () => {
    if(stopping)return;
    stopping=true;
    const timer = setTimeout(() => process.exit(1), 10_000).unref();
    server.close(async () => {
      close();
      await pool?.end();
      clearTimeout(timer);
    });
  });
