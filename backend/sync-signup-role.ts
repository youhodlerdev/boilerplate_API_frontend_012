import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { readConfig } from "./config.js";
import { ApiError } from "./errors.js";
import { JsonHttp } from "./http.js";
import { walletSignupPermissions } from "./signup.js";

const roleName = "Wallet Customer";
const roleSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  scope_ref: z.string().nullable(),
  status: z.string(),
  platform_managed: z.boolean(),
  permissions: z.array(z.string()),
  etag: z.string().min(1),
});
const rolePage = z.object({ items: z.array(roleSchema), next_page_token: z.string().nullable() });

async function main() {
  const { audience, baseUrl } = readConfig();
  if (!audience) throw new Error("Configure B2B2X_FEDERATION_AUDIENCE for the signup Enterprise.");
  const token = z.string().min(1).max(8192).regex(/^[A-Za-z0-9._~+\/-]+={0,2}$/)
    .safeParse(readFileSync(0, "utf8").trim());
  if (!token.success) throw new Error("Provide an Enterprise administrator bearer token through stdin.");
  const roleRef = z.templateLiteral(["roles/", z.uuid()]).optional().parse(process.env.SIGNUP_ROLE_REF || undefined);
  const http = new JsonHttp(baseUrl);
  const auth = { token: token.data };
  const idempotencyKey = createHash("sha256").update(`wallet-signup-role:${audience}`).digest("hex");
  let role: z.infer<typeof roleSchema> | undefined;
  if (roleRef) {
    role = await http.request(`/${roleRef}`, roleSchema, auth);
    if (`roles/${role.id}` !== roleRef) throw new Error("The API returned a different signup role.");
  } else {
    let cursor: string | null = null;
    const seen = new Set<string>();
    do {
      const query = new URLSearchParams({ scope_ref: audience, status: "active", page_size: "100" });
      if (cursor) query.set("page_token", cursor);
      const page = await http.request(`/roles?${query}`, rolePage, auth);
      for (const candidate of page.items.filter(({ name }) => name === roleName)) {
        if (role) throw new Error("Multiple Wallet Customer roles exist. Set SIGNUP_ROLE_REF explicitly.");
        role = candidate;
      }
      cursor = page.next_page_token;
      if (cursor && seen.has(cursor)) throw new Error("The role list did not advance.");
      if (cursor) seen.add(cursor);
    } while (cursor);
  }
  if (!role) {
    role = await http.request("/roles", roleSchema, {
      ...auth,
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: { name: roleName, scope_ref: audience, permissions: walletSignupPermissions },
    });
  }
  if (role.scope_ref !== audience || role.status !== "active" || role.platform_managed ||
      role.permissions.some((permission) => !walletSignupPermissions.includes(permission))) {
    throw new Error("The role must be an active custom wallet role in the signup Enterprise.");
  }
  const rolePath = `/roles/${role.id}`;
  if (walletSignupPermissions.some((permission) => !role.permissions.includes(permission))) {
    await http.request(rolePath, roleSchema, {
      ...auth,
      method: "PATCH",
      headers: { "If-Match": role.etag },
      body: { permissions: walletSignupPermissions },
    });
  }
  const saved = await http.request(rolePath, roleSchema, auth);
  if (saved.id !== role.id || saved.scope_ref !== audience || saved.status !== "active" ||
      saved.permissions.length !== walletSignupPermissions.length ||
      walletSignupPermissions.some((permission) => !saved.permissions.includes(permission))) {
    throw new Error("The wallet role permissions could not be confirmed.");
  }
  console.log(`SIGNUP_ROLE_REF=roles/${saved.id}`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof ApiError ? `Edge refused the role request (HTTP ${error.status}).`
    : error instanceof Error ? error.message : "Wallet signup role setup failed.");
  process.exitCode = 1;
}
