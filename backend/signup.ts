import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { z } from "zod";
import type { Config } from "./config.js";
import { ApiError } from "./errors.js";
import { JsonHttp, type Fetch } from "./http.js";
import { hashPassword, verifyPassword } from "./idp/sandbox-password.js";

export const signupInput = z
  .object({
    // Shown in the wallet and on the Client; sign-in uses the email address only.
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\p{Cc}]+$/u),
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    password: z.string().min(8).max(1024),
  })
  .strict();
export const walletSignupPermissions = [
  "clients.read",
  "accounts.read",
  "accounts.create",
  "deposits.read",
  "deposit_instructions.read",
  "deposit_instructions.create",
  "withdrawals.read",
  "withdrawals.create",
  "conversions.read",
  "conversions.create",
  "internal_transfers.read",
  "internal_transfers.create",
  "funding_endpoints.read",
  "funding_endpoints.provision",
  "withdrawal_destinations.read",
  "withdrawal_destinations.create",
  "withdrawal_destinations.manage",
  "feature_flags.read",
  "kyc.start_own",
];
const conflict = () =>
  new ApiError(409, "signup_conflict", "Registration details are unavailable; sign in or contact support");
const pending = () =>
  new ApiError(
    409,
    "signup_pending",
    "Registration is saved; retry with the same details or contact support",
  );
const mismatch = () => new ApiError(503, "signup_unavailable", "Registration configuration needs attention");
const clientSchema = z.object({
  id: z.uuid(),
  scope_ref: z.string(),
  external_id: z.string().nullish(),
  status: z.string(),
  default_client_account: z.string().nullable().optional(),
});
const userSchema = z.object({
  id: z.uuid(),
  scope_ref: z.string(),
  email: z.string().nullish(),
  status: z.string(),
  federation: z.object({ issuer: z.string(), external_subject: z.string() }).nullable().optional(),
});
const assignmentSchema = z.object({
  id: z.uuid(),
  principal_ref: z.string(),
  role_ref: z.string(),
  scope_ref: z.string(),
  scope_anchor_kind: z.string(),
  scope_propagation: z.string(),
  status: z.string(),
});
type Registration = {
  subject: string;
  display_name: string;
  email: string;
  enterprise_ref: string;
  issuer: string;
  role_ref: string | null;
  role_policy_pinned: boolean;
  provisioner_id: string;
  client_id: string | null;
  actor_id: string | null;
  completed: boolean;
  has_aggregate_step: boolean;
  registration_id: string | null;
};

// Service credentials are used only for admission. Wallet reads/actions still use human tokens.
export class Signup {
  private http: JsonHttp;
  constructor(
    private pool: pg.Pool,
    private config: Config,
    fetcher?: Fetch,
  ) {
    this.http = new JsonHttp(config.baseUrl, fetcher);
  }
  private async limit(db: pg.PoolClient, key: string, max: number, seconds: number) {
    const hash = createHash("sha256").update(`signup:${key}`).digest("hex");
    const { rows } = await db.query<{ count: number }>(
      `INSERT INTO login_limits(key,count,expires)
      VALUES($1,1,NOW()+$2*interval '1 second') ON CONFLICT(key) DO UPDATE SET
      count=CASE WHEN login_limits.expires<=NOW() THEN 1 ELSE login_limits.count+1 END,
      expires=CASE WHEN login_limits.expires<=NOW() THEN excluded.expires ELSE login_limits.expires END
      RETURNING count`,
      [hash, seconds],
    );
    if (rows[0].count > max) throw new ApiError(429, "rate_limited", "Try again later");
  }
  private async reserve(input: z.infer<typeof signupInput>, ip: string) {
    const db = await this.pool.connect();
    try {
      await this.limit(db, `ip:${ip}`, 5, 3600);
      const existing = await db.query<{ subject: string; password_hash: string }>(
        "SELECT subject,password_hash FROM sandbox_identity_users WHERE email=$1",
        [input.email],
      );
      if (existing.rows.length) {
        // A retry resumes with the same email and password; the name saved first stays.
        const user = existing.rows[0];
        if (!(await verifyPassword(input.password, user.password_hash))) throw conflict();
        const row = await db.query("SELECT subject FROM wallet_signups WHERE subject=$1", [user.subject]);
        if (!row.rowCount) throw conflict();
        return user.subject;
      }
      await this.limit(db, "daily", 100, 86400);
      const hash = await hashPassword(input.password),
        subject = randomUUID();
      await db.query("BEGIN");
      try {
        await db.query(
          `INSERT INTO sandbox_identity_users(subject,email,display_name,password_hash,credential_version,active)
          VALUES($1,$2,$3,$4,$5,false)`,
          [subject, input.email, input.name, hash, randomUUID()],
        );
        await db.query(
          `INSERT INTO wallet_signups(subject,enterprise_ref,issuer,role_ref,provisioner_id,role_policy_pinned)
          VALUES($1,$2,$3,$4,$5,true)`,
          [
            subject,
            this.config.audience,
            this.config.issuer,
            this.config.signup!.roleRef,
            this.config.signup!.clientId,
          ],
        );
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        if ((error as { code?: string }).code === "23505") throw conflict();
        throw error;
      }
      return subject;
    } finally {
      db.release();
    }
  }
  private async list<T>(
    path: string,
    query: Record<string, string>,
    schema: z.ZodType<T>,
    token: string,
  ): Promise<T[]> {
    const items: T[] = [],
      seen = new Set<string>();
    let cursor: string | null = null;
    do {
      const params = new URLSearchParams({
        ...query,
        page_size: "100",
        ...(cursor ? { page_token: cursor } : {}),
      });
      const page: { items: T[]; next_page_token: string | null } = await this.http.request(
        `${path}?${params}`,
        z.object({ items: z.array(schema), next_page_token: z.string().nullable() }),
        { token },
      );
      items.push(...page.items);
      cursor = page.next_page_token;
      if (cursor && seen.has(cursor)) throw mismatch();
      if (cursor) seen.add(cursor);
    } while (cursor);
    return items;
  }
  private async step<T>(
    db: pg.PoolClient,
    subject: string,
    name: string,
    path: string,
    body: Record<string, unknown>,
    token: string,
    schema: z.ZodType<T>,
    reconcile: (previousKey?: string) => Promise<T | undefined>,
  ): Promise<T> {
    await db.query(
      `INSERT INTO wallet_signup_steps(subject,step,idempotency_key,path,body)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [subject, name, randomUUID(), path, body],
    );
    const {
      rows: [journal],
    } = await db.query<{ idempotency_key: string; attempted: boolean; matches: boolean }>(
      "SELECT idempotency_key,attempted,(path=$3 AND body=$4::jsonb) AS matches FROM wallet_signup_steps WHERE subject=$1 AND step=$2",
      [subject, name, path, JSON.stringify(body)],
    );
    if (!journal.matches) throw mismatch();
    const found = await reconcile(journal.attempted ? journal.idempotency_key : undefined);
    if (found) return found;
    if (journal.attempted) throw pending();
    await db.query("UPDATE wallet_signup_steps SET attempted=true WHERE subject=$1 AND step=$2", [
      subject,
      name,
    ]);
    try {
      return await this.http.request(path, schema, {
        token,
        method: "POST",
        body,
        headers: { "Idempotency-Key": journal.idempotency_key },
      });
    } catch {
      throw pending();
    }
  }
  private async validateRole(roleRef: string, enterpriseRef: string, token: string) {
    const role = await this.http.request(
      `/roles/${roleRef.slice(6)}`,
      z.object({
        id: z.uuid(),
        scope_ref: z.string().nullable(),
        status: z.string(),
        permissions: z.array(z.string()),
      }),
      { token },
    );
    if (
      `roles/${role.id}` !== roleRef ||
      role.scope_ref !== enterpriseRef ||
      role.status !== "active" ||
      role.permissions.some((p) => !walletSignupPermissions.includes(p))
    )
      throw mismatch();
  }

  private async grantRole(
    db: pg.PoolClient,
    subject: string,
    userId: string,
    clientRef: string,
    roleRef: string,
    token: string,
  ) {
    const assignment = {
      principal_ref: `users/${userId}`,
      role_ref: roleRef,
      scope_ref: clientRef,
      scope_anchor_kind: "explicit",
      scope_propagation: "subtree",
    };
    const checkAssignment = (a: z.infer<typeof assignmentSchema>) => {
      if (a.status !== "active" || Object.entries(assignment).some(([k, v]) => a[k as keyof typeof a] !== v))
        throw mismatch();
      return a;
    };
    return checkAssignment(
      await this.step(
        db,
        subject,
        "grant",
        "/role-assignments",
        assignment,
        token,
        assignmentSchema,
        async () => {
          const rows = await this.list(
            "/role-assignments",
            {
              principal_ref: assignment.principal_ref,
              scope_ref: clientRef,
              role_ref: roleRef,
              status: "active",
            },
            assignmentSchema,
            token,
          );
          if (rows.length > 1) throw mismatch();
          return rows[0] && checkAssignment(rows[0]);
        },
      ),
    );
  }

  async register(raw: unknown, ip: string) {
    const input = signupInput.parse(raw);
    if (!this.config.signup || !this.config.enabled) throw mismatch();
    const subject = await this.reserve(input, ip),
      db = await this.pool.connect();
    let locked = false;
    try {
      locked = (
        await db.query<{ locked: boolean }>("SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked", [
          `signup:${subject}`,
        ])
      ).rows[0].locked;
      if (!locked) throw pending();
      const {
        rows: [r],
      } = await db.query<Registration>(
        `SELECT s.*,u.email,u.display_name, EXISTS (
        SELECT 1 FROM wallet_signup_steps j WHERE j.subject=s.subject AND j.path='/client-registrations'
      ) AS has_aggregate_step FROM wallet_signups s
        JOIN sandbox_identity_users u USING(subject) WHERE subject=$1`,
        [subject],
      );
      if (!r || r.enterprise_ref !== this.config.audience || r.issuer !== this.config.issuer)
        throw mismatch();
      if (r.completed) return;
      if (r.has_aggregate_step || r.registration_id) throw pending();
      const signup = this.config.signup;
      const roleRef = signup.roleRef;
      if (r.provisioner_id !== signup.clientId) throw mismatch();
      if (r.role_policy_pinned || r.role_ref !== null) {
        if (r.role_ref !== roleRef) throw mismatch();
      } else {
        if (r.client_id || r.actor_id) throw pending();
        await db.query("UPDATE wallet_signups SET role_ref=$2,role_policy_pinned=true WHERE subject=$1", [
          subject,
          roleRef,
        ]);
      }
      const credential = await this.http.request(
        "/oauth/token",
        z.object({ access_token: z.string().min(1) }),
        {
          method: "POST",
          body: {
            grant_type: "client_credentials",
            client_id: this.config.signup.clientId,
            client_secret: this.config.signup.clientSecret,
          },
        },
      );
      const token = credential.access_token;
      if (roleRef) await this.validateRole(roleRef, r.enterprise_ref, token);
      const externalId = `wallet-signup:${r.subject}`;
      const checkClient = (c: z.infer<typeof clientSchema>) => {
        if (
          c.scope_ref !== r.enterprise_ref ||
          c.external_id !== externalId ||
          c.status !== "active" ||
          (r.client_id && c.id !== r.client_id)
        )
          throw mismatch();
        return c;
      };
      const client = checkClient(
        await this.step(
          db,
          subject,
          "client",
          "/clients",
          {
            scope_ref: r.enterprise_ref,
            display_name: r.display_name,
            external_id: externalId,
          },
          token,
          clientSchema,
          async (previousKey) => {
            const rows = await this.list(
              "/clients",
              { scope_ref: r.enterprise_ref, external_id: externalId },
              clientSchema,
              token,
            );
            if (rows.length > 1 || (rows.length && !previousKey && !r.client_id)) throw mismatch();
            return rows[0] && checkClient(rows[0]);
          },
        ),
      );
      await db.query("UPDATE wallet_signups SET client_id=$2 WHERE subject=$1", [subject, client.id]);
      if (!client.default_client_account) throw pending();
      const clientRef = `clients/${client.id}`;
      const checkUser = (u: z.infer<typeof userSchema>) => {
        if (
          u.scope_ref !== clientRef ||
          u.email?.toLowerCase() !== r.email ||
          (r.actor_id && u.id !== r.actor_id) ||
          !["active", "pending_activation"].includes(u.status)
        )
          throw mismatch();
        return u;
      };
      const userBody = { scope_ref: clientRef, email: r.email, display_name: r.display_name };
      const user = checkUser(
        await this.step(db, subject, "user", "/users", userBody, token, userSchema, async (previousKey) => {
          if (r.actor_id)
            return checkUser(await this.http.request(`/users/${r.actor_id}`, userSchema, { token }));
          const rows = (
            await this.list(
              "/users",
              { scope_ref: clientRef, include_descendants: "false" },
              userSchema,
              token,
            )
          ).filter((x) => x.email?.toLowerCase() === r.email);
          if (!rows.length) return undefined;
          if (rows.length !== 1 || !previousKey) throw conflict();
          const candidate = checkUser(rows[0]);
          const original = await this.http
            .request("/users", userSchema, {
              token,
              method: "POST",
              body: userBody,
              headers: { "Idempotency-Key": previousKey },
            })
            .catch(() => {
              throw pending();
            });
          if (original.id !== candidate.id) throw mismatch();
          return candidate;
        }),
      );
      if (
        user.federation &&
        (user.federation.issuer !== r.issuer || user.federation.external_subject !== subject)
      )
        throw mismatch();
      await db.query("UPDATE wallet_signups SET actor_id=$2 WHERE subject=$1", [subject, user.id]);
      const grant = roleRef ? await this.grantRole(db, subject, user.id, clientRef, roleRef, token) : null;
      const checkBinding = (u: z.infer<typeof userSchema>) => {
        checkUser(u);
        if (
          u.id !== user.id ||
          u.status !== "active" ||
          u.federation?.issuer !== r.issuer ||
          u.federation.external_subject !== subject
        )
          throw mismatch();
        return u;
      };
      checkBinding(
        await this.step(
          db,
          subject,
          "binding",
          `/users/${user.id}/federation-binding`,
          {
            issuer_uri: r.issuer,
            external_subject: subject,
          },
          token,
          userSchema,
          async () => {
            const current = await this.http.request(`/users/${user.id}`, userSchema, { token });
            checkUser(current);
            return current.federation ? checkBinding(current) : undefined;
          },
        ),
      );
      // Activation and completion are atomic. Retrying a completed signup never resets
      // a password, reactivates a deactivated user, or bypasses enrolled TOTP.
      await db.query("BEGIN");
      try {
        await db.query("UPDATE sandbox_identity_users SET active=true WHERE subject=$1", [subject]);
        await db.query("UPDATE wallet_signups SET completed=true,role_assignment_id=$2 WHERE subject=$1", [
          subject,
          grant?.id ?? null,
        ]);
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      }
    } finally {
      // Never return a connection carrying a session-level lock to the pool.
      if (locked) {
        try {
          await db.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [`signup:${subject}`]);
        } catch {
          db.release(true);
          locked = false;
        }
        if (locked) db.release();
      } else db.release();
    }
  }
}
