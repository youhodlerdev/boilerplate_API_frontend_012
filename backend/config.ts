import { z } from "zod";

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const enabled = z.enum(["true", "false"]).default("false").parse(env.B2B2X_ENABLED) === "true";
  const production = env.NODE_ENV === "production";
  const port = z.coerce.number().int().min(1).max(65535).default(3000).parse(env.PORT);
  const origin = env.APP_ORIGIN || env.RENDER_EXTERNAL_URL || "http://localhost:5173";
  const parsedOrigin = new URL(origin);
  if (origin !== parsedOrigin.origin || (production && parsedOrigin.protocol !== "https:"))
    throw new Error("APP_ORIGIN must be an origin; HTTPS is required in production");
  const secret = env.SESSION_SECRET || undefined;
  if (secret && secret.length < 32) throw new Error("SESSION_SECRET needs at least 32 characters");
  const databaseUrl = env.DATABASE_URL || undefined;
  const baseUrl = env.B2B2X_BASE_URL || "https://b2b2x-sandbox.youhodler.com/api";
  const localEdge = env.NODE_ENV === "development" &&
    origin === "http://localhost:5173" && baseUrl === "http://localhost:3700/api";
  if (baseUrl !== "https://b2b2x-sandbox.youhodler.com/api" && !localEdge)
    throw new Error("Use the Sandbox API or the local Edge API in development");
  if (env.IDENTITY_TUNNEL_URL || env.IDENTITY_TUNNEL_SECRET || env.KRATOS_PUBLIC_URL ||
      env.RENDER_KRATOS_HOST || env.RENDER_IDP_HOST || env.PUBLISH_IDENTITY_DISCOVERY === "true" ||
      (env.IDENTITY_MODE && env.IDENTITY_MODE !== "sandbox_password"))
    throw new Error("Remove obsolete Kratos and tunnel configuration before enabling the Render identity flow");
  const identityKeySecret = env.IDP_KEY_ENCRYPTION_SECRET || undefined;
  if (identityKeySecret && identityKeySecret.length < 32)
    throw new Error("IDP_KEY_ENCRYPTION_SECRET needs at least 32 characters");
  if (identityKeySecret && !databaseUrl) throw new Error("Identity initialization requires DATABASE_URL");
  const issuer = identityKeySecret ? `${origin}/idp` : undefined;
  if (env.OIDC_ISSUER_URL && env.OIDC_ISSUER_URL !== `${origin}/idp`)
    throw new Error("The issuer must be APP_ORIGIN/idp");
  const audience = env.B2B2X_FEDERATION_AUDIENCE || undefined;
  if (audience) z.string().regex(/^enterprises\/[0-9a-f-]{36}$/i).parse(audience);
  if (enabled && (!secret || !databaseUrl || !issuer || !audience))
    throw new Error("Live mode requires DATABASE_URL, SESSION_SECRET, IDP_KEY_ENCRYPTION_SECRET and B2B2X_FEDERATION_AUDIENCE");
  const identityClientId = z.string().min(1).max(255).parse(env.IDP_CLIENT_ID || "projectspodone-wallet");
  const signupEnabled = z.enum(["true", "false"]).default("false").parse(env.SIGNUP_ENABLED) === "true";
  const signup = signupEnabled ? {
    clientId: z.uuid().parse(env.SIGNUP_CLIENT_ID),
    clientSecret: z.string().min(1).parse(env.SIGNUP_CLIENT_SECRET),
    roleRef: z.templateLiteral(["roles/", z.uuid()]).optional().parse(env.SIGNUP_ROLE_REF || undefined) ?? null,
  } : undefined;
  if (signup && !enabled) throw new Error("Signup requires configured Sandbox integration");
  return { signup, enabled, identityClientId, identityKeySecret, identityMode: "sandbox_password" as const,
    localSimulation: !production && env.LOCAL_WALLET_FIXTURES === "true",
    production, port, origin, secret, databaseUrl, baseUrl, localEdge, issuer, audience };
}
export type Config = ReturnType<typeof readConfig>;
