import { randomBytes } from "node:crypto";
import session from "express-session";
import connectPg from "connect-pg-simple";
import type { Request } from "express";
import type pg from "pg";
import type { Config } from "./config.js";

declare module "express-session" {
  interface SessionData {
    csrf?: string;
    pendingMfa?: { token: string; expires: number };
  }
}
export const sessionName = (production: boolean) =>
  production ? "__Host-projectspodone.sid" : "projectspodone.sid";
export function makeSessions(config: Config, pool: pg.Pool) {
  const Store = connectPg(session);
  const store = new Store({
    pool,
    tableName: "session",
    createTableIfMissing: false,
    errorLog: () => console.error("Session store failed"),
  });
  const middleware = session({
    name: sessionName(config.production),
    secret: config.secret!,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: config.production,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 1000,
    },
  });
  return { middleware, store };
}
export const csrf = (req: Request) =>
  (req.session.csrf ??= randomBytes(32).toString("hex"));
export const save = (req: Request) =>
  new Promise<void>((resolve, reject) =>
    req.session.save((error) => (error ? reject(error) : resolve())),
  );
export const regenerate = (req: Request) =>
  new Promise<void>((resolve, reject) =>
    req.session.regenerate((error) => (error ? reject(error) : resolve())),
  );
export const destroy = (req: Request) =>
  new Promise<void>((resolve, reject) =>
    req.session.destroy((error) => (error ? reject(error) : resolve())),
  );
