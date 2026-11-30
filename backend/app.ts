import { createHash, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import helmet from "helmet";
import { z } from "zod";
import type pg from "pg";
import type { Config } from "./config.js";
import { databaseReady, WALLET_DATA_VERSION } from "./database.js";
import { ApiError } from "./errors.js";
import { makeSessions, csrf, save, destroy, sessionName } from "./sessions.js";
import { Edge } from "./edge.js";
import { SandboxPasswordIdentity, sandboxIdentityRouter } from "./idp/sandbox-password.js";
import { Auth } from "./auth.js";
import { accessContext, families, pageToken, uuid } from "./schemas.js";
import { Signup, signupInput } from "./signup.js";
import { walletRouter } from "./wallet.js";
import { agreementAcceptance, agreementLocale, twoFactorCode } from "../shared/challenges.js";
import { agreementScope, readAgreements, requireAgreements, submitAgreement } from "./agreements.js";
import {
  VerificationLinks, canOpenVerificationLink, issueVerificationInput,
  requestOwnVerification, selfVerificationRequest,
} from "./verification-links.js";

export function createApp(
  config: Config,
  pool?: pg.Pool,
  dependencies?: { auth?: Auth; clientDirectory?: string; sandboxIdentity?: SandboxPasswordIdentity; signup?: Signup },
) {
  const app = express();
  app.disable("x-powered-by");
  if (config.production) app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "script-src": ["'self'"],
          "style-src": ["'self'"],
          "img-src": ["'self'", "data:"],
          "connect-src": ["'self'"],
          "upgrade-insecure-requests": config.production ? [] : null,
        },
      },
      strictTransportSecurity: config.production ? undefined : false,
    }),
  );
  app.use(["/api", "/health"], (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/health", async (_req, res) => {
    let ready = await databaseReady(pool);
    if (ready && config.identityMode === "sandbox_password") {
      try {
        await pool!.query("SELECT subject FROM sandbox_identity_users LIMIT 0");
        await pool!.query("SELECT token_hash FROM sandbox_identity_sessions LIMIT 0");
        await pool!.query("SELECT client_ref FROM wallet_verification_links LIMIT 0");
        if (config.signup) {
          await pool!.query("SELECT subject FROM wallet_signups LIMIT 0");
          await pool!.query("SELECT idempotency_key FROM wallet_signup_steps LIMIT 0");
        }
      } catch { ready = false; }
    }
    res
      .status(ready ? 200 : 503)
      .json({ status: ready ? "ok" : "unavailable" });
  });
  app.get("/api/status", async (_req, res) =>
    res.json({
      integration: config.enabled ? "configured" : "not_configured",
      sessions: Boolean(config.secret) && (await databaseReady(pool)),
      identity: config.identityMode,
      signup: Boolean(config.signup),
      localSimulation: config.localSimulation,
      contract: "0.1.0",
      walletDataVersion: WALLET_DATA_VERSION,
    }),
  );

  if (config.enabled && !dependencies?.auth && !dependencies?.sandboxIdentity)
    throw new Error("Sandbox identity must be initialized before serving requests");
  app.use("/idp", dependencies?.sandboxIdentity
    ? sandboxIdentityRouter(dependencies.sandboxIdentity)
    : (_req, res) => { res.status(404).json({ code: "not_found" }); });

  const auth =
    dependencies?.auth ??
    (config.enabled && pool
      ? new Auth(
          pool,
          new Edge(config.baseUrl),
          dependencies!.sandboxIdentity!,
          config,
        )
      : undefined);
  const sessions =
    pool && config.secret ? makeSessions(config, pool) : undefined;
  const verificationLinks = pool && auth && config.identityKeySecret && config.audience
    ? new VerificationLinks(pool, auth.edge, config.audience, config.identityKeySecret)
    : undefined;
  const gate: RequestHandler = (_req, _res, next) => {
    if (!config.enabled)
      return next(
        new ApiError(
          503,
          "integration_not_configured",
          "Integration not configured",
        ),
      );
    if (!auth || !sessions)
      return next(
        new ApiError(503, "sessions_unavailable", "Sessions are unavailable"),
      );
    next();
  };
  const checkCsrf: RequestHandler = (req, _res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const received = Buffer.from(req.get("x-csrf-token") || "");
    const expected = Buffer.from(req.session.csrf || "");
    if (
      req.get("origin") !== config.origin ||
      !expected.length ||
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    )
      return next(
        new ApiError(403, "csrf_failed", "Reload the page and try again"),
      );
    next();
  };
  const router = express.Router();
  app.post("/api/admin/verification-links", gate, express.json({ limit: "8kb" }), async (req, res) => {
    const bearer = req.get("authorization")?.match(/^Bearer ([A-Za-z0-9._~+\/-]+={0,2})$/i)?.[1];
    if (!bearer) throw new ApiError(401, "session_expired", "An Enterprise administrator bearer token is required");
    const result = await verificationLinks!.issue(bearer, issueVerificationInput.parse(req.body));
    res.status(result.state === "published" ? 201 : 200).json(result);
  });
  router.use(gate);
  if (sessions) router.use(sessions.middleware);
  router.use(express.json({ limit: "8kb" }), checkCsrf);
  router.get("/session", async (req, res) => {
    const csrfToken = csrf(req);
    await save(req);
    try {
      const record = await auth!.currentForProfile(req.sessionID);
      const profile = await auth!.edge.profile(record.accessToken);
      if (
        profile.principal.id !== record.subject ||
        profile.principal.kind !== "user"
      )
        throw new ApiError(403, "access_denied", "Profile identity mismatch");
      res.json({
        state: "authenticated",
        capabilities: record.capabilities,
        csrfToken,
        principal: {
          ...profile.principal,
          display_name:
            profile.principal.display_name || record.identityTraits.name || null,
          email: profile.principal.email || record.identityTraits.email,
        },
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401)
        res.json({ state: "anonymous", csrfToken });
      else throw error;
    }
  });
  router.get("/agreements", async (req, res) => {
    const scope = agreementScope.parse(req.query.scope);
    const locale = agreementLocale.default("en").parse(req.query.locale);
    const record = await auth!.currentForProfile(req.sessionID);
    res.json(await readAgreements(auth!.edge, record, scope, locale));
  });
  router.post("/agreements/accept", async (req, res) => {
    const scope = agreementScope.parse(req.query.scope);
    const locale = agreementLocale.default("en").parse(req.query.locale);
    const input = agreementAcceptance.parse(req.body);
    const record = await auth!.currentForProfile(req.sessionID);
    res.json(await submitAgreement(auth!.edge, record, scope, locale, input));
  });
  router.get("/verification", async (req, res) => {
    const record = await auth!.current(req.sessionID);
    const { status, selfStartAllowed } = await auth!.edge.verification(record.accessToken, record);
    const linkAvailable = canOpenVerificationLink(status) && await verificationLinks!.available(record.clientRef);
    let canStart = false;
    if (selfStartAllowed && !linkAvailable) {
      const context = await auth!.edge.http.request("/me/capabilities", accessContext, { token: record.accessToken })
        .catch(() => null);
      canStart = context?.subject === record.subject && context.context === record.clientRef &&
        context.capabilities.includes("kyc.start_own");
    }
    res.set("Cache-Control", "private, no-store").json({ status, linkAvailable, ...(canStart ? { canStart: true } : {}) });
  });
  router.post("/verification/start", async (req, res) => {
    const input = selfVerificationRequest.parse(req.body);
    const record = await auth!.current(req.sessionID);
    const result = await requestOwnVerification(auth!.edge, record.accessToken, input);
    res.set("Cache-Control", "no-store").json(result);
  });
  router.get("/verification/link", async (req, res) => {
    const record = await auth!.current(req.sessionID);
    const { status } = await auth!.edge.verification(record.accessToken, record);
    const link = canOpenVerificationLink(status) && await verificationLinks!.open(record.clientRef);
    if (!link) throw new ApiError(404, "verification_link_unavailable", "Verification link is unavailable");
    res.set("Referrer-Policy", "no-referrer").redirect(303, link);
  });
  const limitLogin: RequestHandler = async (req, _res, next) => {
    const key = createHash("sha256")
      .update(req.ip || "unknown")
      .digest("hex");
    await pool!.query("DELETE FROM login_limits WHERE expires<NOW()");
    const result = await pool!.query<{ count: number }>(
      `INSERT INTO login_limits(key,count,expires) VALUES($1,1,NOW()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET count=login_limits.count+1 RETURNING count`,
      [key],
    );
    if (result.rows[0].count > 15)
      throw new ApiError(
        429,
        "rate_limited",
        "Too many attempts; try in 15 minutes",
      );
    next();
  };
  const signup = dependencies?.signup ?? (config.signup && pool ? new Signup(pool, config) : undefined);
  router.post("/auth/signup", limitLogin, async (req, res) => {
    if (!signup) throw new ApiError(503, "signup_unavailable", "Registration is unavailable");
    const input = signupInput.parse(req.body);
    await signup.register(input, req.ip || "unknown");
    // Human login still goes through the normal password and enrollment-aware MFA flow.
    res.json(await auth!.password(req, input.email, input.password));
  });
  router.post("/auth/login", limitLogin, async (req, res) => {
    const input = z
      .object({
        email: z.string().trim().min(1).max(254),
        password: z.string().min(1).max(1024),
      })
      .strict()
      .parse(req.body);
    res.json(await auth!.password(req, input.email, input.password));
  });
  router.post("/auth/mfa", limitLogin, async (req, res) => {
    const input = z.object({ code: z.string().regex(/^\d{6}$/) }).strict().parse(req.body);
    res.json(await auth!.mfa(req, input.code));
  });
  router.post("/auth/step-up", limitLogin, async (req, res) => {
    const { code } = z.strictObject({ code: twoFactorCode }).parse(req.body);
    await auth!.stepUp(req.sessionID, code);
    res.json({ state: "verified" });
  });
  router.get("/auth/totp", async (req, res) => {
    const record = await auth!.currentForProfile(req.sessionID);
    res.json(await dependencies!.sandboxIdentity!.factorStatus(record.identityToken));
  });
  router.post("/auth/totp/setup", limitLogin, async (req, res) => {
    const input = z.object({ password: z.string().min(1).max(1024) }).strict().parse(req.body);
    const record = await auth!.currentForProfile(req.sessionID);
    res.json(await dependencies!.sandboxIdentity!.prepareTotp(record.identityToken, input.password));
  });
  for (const action of ["enable", "disable"] as const) {
    router.post(`/auth/totp/${action}`, limitLogin, async (req, res) => {
      const input = z.object({ code: z.string().regex(/^\d{6}$/), password: z.string().min(1).max(1024).optional() }).strict().parse(req.body);
      if (action === "disable" && !input.password) throw new ApiError(400, "invalid_request", "Password is required");
      const record = await auth!.currentForProfile(req.sessionID);
      if (action === "enable") await dependencies!.sandboxIdentity!.enableTotp(record.identityToken, input.code);
      else await dependencies!.sandboxIdentity!.disableTotp(record.identityToken, input.password!, input.code);
      await auth!.logout(req.sessionID);
      await destroy(req);
      res.clearCookie(sessionName(config.production), { httpOnly: true, sameSite: "lax", secure: config.production, path: "/" });
      res.json({ state: "signed_out", enabled: action === "enable" });
    });
  }
  router.post("/auth/logout", async (req, res) => {
    let upstreamRevoked = true;
    try {
      upstreamRevoked = await auth!.logout(req.sessionID);
      if (req.session.pendingMfa) await auth!.identity.logout(req.session.pendingMfa.token);
    } finally {
      await destroy(req);
      res.clearCookie(sessionName(config.production), {
        httpOnly: true,
        sameSite: "lax",
        secure: config.production,
        path: "/",
      });
    }
    res.json({ state: "signed_out", upstreamRevoked });
  });
  router.get("/accounts", async (req, res) => {
    const record = await auth!.current(req.sessionID);
    const cursor = pageToken.parse(req.query.page_token);
    res.json(await auth!.edge.accounts(record.accessToken, record, cursor));
  });
  router.post("/accounts", async (req, res) => {
    const input = z.object({ display_name: z.string().trim().min(1).max(120) }).strict().parse(req.body);
    const requestKey = uuid.parse(req.get("idempotency-key"));
    const record = await auth!.current(req.sessionID);
    await requireAgreements(auth!.edge, record, "wallet");
    const key = createHash("sha256").update(`${record.subject}:${record.clientRef}:create-account:${requestKey}`).digest("hex");
    const account = await auth!.edge.createAccount(record.accessToken, record, input.display_name, key);
    res.status(201).json(account);
  });
  router.get("/accounts/:id", async (req, res) => {
    const record = await auth!.current(req.sessionID);
    res.json(await auth!.edge.authorizeAccount(record.accessToken, record, uuid.parse(req.params.id)));
  });
  router.get("/accounts/:id/balances", async (req, res) => {
    const record = await auth!.current(req.sessionID);
    res.json(
      await auth!.edge.balances(
        record.accessToken,
        record,
        uuid.parse(req.params.id),
      ),
    );
  });
  router.get("/accounts/:id/history", async (req, res) => {
    const record = await auth!.current(req.sessionID);
    res.json(
      await auth!.edge.history(
        record.accessToken,
        record,
        uuid.parse(req.params.id),
        families.parse(req.query.family),
        pageToken.parse(req.query.page_token),
      ),
    );
  });
  app.use(
    "/api",
    (req, res, next) => {
      const known =
        /^\/(session|agreements(?:\/accept)?|verification(?:\/(link|start))?|auth\/(login|signup|mfa|step-up|logout|totp(?:\/(setup|enable|disable))?)|accounts(?:\/[^/]+(?:\/(balances|history))?)?)\/?$/.test(
          req.path,
        );
      if (!known && !req.path.startsWith("/wallet/")) {
        res
          .status(404)
          .json({
            error: { code: "not_found", message: "API route not found" },
          });
        return;
      }
      next();
    },
    router,
  );
  if (auth && pool) router.use("/wallet", walletRouter(auth, pool, config.localEdge));
  app.use("/api", (_req, res) =>
    res
      .status(404)
      .json({ error: { code: "not_found", message: "API route not found" } }),
  );

  const clientDirectory =
    dependencies?.clientDirectory ??
    fileURLToPath(new URL("../frontend", import.meta.url));
  app.use(express.static(clientDirectory, { index: false, dotfiles: "deny" }));
  app.get(
    ["/", "/accounts", "/accounts/:id", "/accounts/:id/assets/:asset", "/history", "/profile", "/profile/verification", "/profile/security", "/profile/connection",
      "/settings", "/help", "/login", "/register", "/address-book"],
    (req, res, next) => {
      if (!req.accepts("html")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDirectory, "index.html"));
    },
  );
  app.use((_req, res) =>
    res
      .status(404)
      .json({ error: { code: "not_found", message: "Route not found" } }),
  );
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof ApiError) {
      res
        .status(error.status)
        .json({ error: { code: error.code, message: error.message } });
      return;
    }
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      res
        .status(400)
        .json({
          error: { code: "invalid_request", message: "Invalid request" },
        });
      return;
    }
    console.error("Request failed; details omitted to protect credentials");
    res
      .status(503)
      .json({
        error: { code: "service_unavailable", message: "Service unavailable" },
      });
  };
  app.use(errors);
  return { app, close: () => sessions?.store.close() };
}
