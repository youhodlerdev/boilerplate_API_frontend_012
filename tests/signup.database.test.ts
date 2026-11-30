import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createPool } from "../backend/database.js";
import { migrate } from "../backend/migrate.js";
import { Signup, walletSignupPermissions } from "../backend/signup.js";
import { readConfig } from "../backend/config.js";
import request from "supertest";
import { decodeJwt } from "jose";
import { createApp } from "../backend/app.js";
import { Auth } from "../backend/auth.js";
import { Edge } from "../backend/edge.js";
import { loadSigningKey } from "../backend/idp/keys.js";
import { SandboxPasswordIdentity, hashPassword } from "../backend/idp/sandbox-password.js";

test(
  "signup resumes lost responses without duplicate clients, users, grants or bindings",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    const admin = createPool(url.toString());
    const schema = "signup_" + randomUUID().replaceAll("-", "");
    url.searchParams.set("options", "-c search_path=" + schema);
    const pool = createPool(url.toString());
    const enterprise = `enterprises/${randomUUID()}`,
      role = `roles/${randomUUID()}`,
      provisioner = randomUUID();
    const env = {
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      SESSION_SECRET: "test".repeat(10),
      IDP_KEY_ENCRYPTION_SECRET: "test".repeat(10),
      B2B2X_ENABLED: "true",
      SIGNUP_ENABLED: "true",
      SIGNUP_CLIENT_ID: provisioner,
      SIGNUP_CLIENT_SECRET: "test-only",
      B2B2X_FEDERATION_AUDIENCE: enterprise,
    };
    const config = readConfig({ ...env, SIGNUP_ROLE_REF: role });
    const registrationOnly = readConfig(env);
    const clients: any[] = [],
      users: any[] = [],
      grants: any[] = [],
      posts: { path: string; key: string; body: any }[] = [];
    let fail = "",
      beforeSend = false,
      bindingPosts = 0,
      unsafeRole = false;
    let permissions = walletSignupPermissions;
    const userReceipts = new Map<string, object>();
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input)),
        path = url.pathname.replace("/api", ""),
        body = init?.body ? JSON.parse(String(init.body)) : {};
      if (path === "/oauth/token") return json({ access_token: "machine-fixture" });
      if (path.startsWith("/roles/"))
        return json({
          id: role.slice(6),
          scope_ref: enterprise,
          status: "active",
          permissions: unsafeRole ? ["accounts.read", "users.manage"] : permissions,
        });
      if (init?.method === "POST") {
        const key = new Headers(init.headers).get("Idempotency-Key")!;
        assert.match(key, /^[a-f0-9-]{36}$/);
        if (path === "/users" && userReceipts.has(key)) return json(userReceipts.get(key));
        posts.push({ path, key, body });
        if (beforeSend && path === fail) {
          fail = "";
          throw Error("connection dropped before delivery");
        }
        let result: any;
        if (path === "/clients") {
          result = {
            ...body,
            id: randomUUID(),
            status: "active",
            default_client_account: `client-accounts/${randomUUID()}`,
          };
          clients.push(result);
        } else if (path === "/users") {
          result = { ...body, id: randomUUID(), status: "active", federation: null };
          users.push(result);
          userReceipts.set(key, { ...result });
        } else if (path === "/role-assignments") {
          result = { ...body, id: randomUUID(), status: "active" };
          grants.push(result);
        } else if (path.endsWith("/federation-binding")) {
          bindingPosts++;
          result = users.find((x) => path === `/users/${x.id}/federation-binding`);
          result.federation = { issuer: body.issuer_uri, external_subject: body.external_subject };
        } else throw Error(`Unexpected POST ${path}`);
        if (path === fail || (fail === "binding" && path.endsWith("/federation-binding"))) {
          fail = "";
          throw Error("response lost after remote commit");
        }
        return json(result);
      }
      if (path === "/clients")
        return json({
          items: clients.filter(
            (x) =>
              x.scope_ref === url.searchParams.get("scope_ref") &&
              x.external_id === url.searchParams.get("external_id"),
          ),
          next_page_token: null,
        });
      if (path === "/users")
        return json({
          items: users.filter((x) => x.scope_ref === url.searchParams.get("scope_ref")),
          next_page_token: null,
        });
      if (path === "/role-assignments")
        return json({
          items: grants.filter(
            (x) =>
              x.principal_ref === url.searchParams.get("principal_ref") &&
              x.scope_ref === url.searchParams.get("scope_ref"),
          ),
          next_page_token: null,
        });
      if (path.startsWith("/users/")) return json(users.find((x) => path === `/users/${x.id}`));
      throw Error(`Unexpected GET ${path}`);
    };
    const input = () => ({
      name: "Fixture Customer",
      email: `${randomUUID()}@example.com`,
      password: "fixture-password-only",
    });
    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
      await migrate(pool);
      await migrate(pool);
      for (const failure of ["/clients", "/users", "/role-assignments", "binding"]) {
        const data = input();
        fail = failure;
        await assert.rejects(new Signup(pool, config, fetcher).register(data, randomUUID()), {
          code: "signup_pending",
        });
        const [reserved] = (
          await pool.query("SELECT * FROM sandbox_identity_users WHERE email=$1", [data.email])
        ).rows;
        await assert.rejects(
          new Signup(pool, config, fetcher).register(
            { ...data, password: "different-password" },
            randomUUID(),
          ),
          { code: "signup_conflict" },
        );
        await new Signup(pool, config, fetcher).register(data, randomUUID());
        await new Signup(pool, config, fetcher).register(data, randomUUID());
        assert.equal(clients.filter((x) => x.external_id === `wallet-signup:${reserved.subject}`).length, 1);
        const client = clients.find((x) => x.external_id === `wallet-signup:${reserved.subject}`);
        assert.equal(users.filter((x) => x.scope_ref === `clients/${client.id}`).length, 1);
        assert.equal(grants.filter((x) => x.scope_ref === `clients/${client.id}`).length, 1);
        const [complete] = (
          await pool.query("SELECT * FROM wallet_signups WHERE subject=$1", [reserved.subject])
        ).rows;
        assert.equal(complete.completed, true);
        await pool.query("UPDATE sandbox_identity_users SET active=false,totp_secret=$2 WHERE subject=$1", [
          reserved.subject,
          { preserve: "encrypted-factor-fixture" },
        ]);
        await new Signup(pool, config, fetcher).register(data, randomUUID());
        const [unchanged] = (
          await pool.query("SELECT active,totp_secret FROM sandbox_identity_users WHERE subject=$1", [
            reserved.subject,
          ])
        ).rows;
        assert.equal(unchanged.active, false);
        assert.deepEqual(unchanged.totp_secret, { preserve: "encrypted-factor-fixture" });
      }
      assert.equal(clients.length, 4);
      assert.equal(users.length, 4);
      assert.equal(grants.length, 4);
      assert.equal(bindingPosts, 4);
      assert.equal(new Set(posts.map((x) => x.key)).size, posts.length);
      const uncertain = input();
      fail = "/clients";
      beforeSend = true;
      await assert.rejects(new Signup(pool, config, fetcher).register(uncertain, randomUUID()), {
        code: "signup_pending",
      });
      const count = posts.length;
      await assert.rejects(new Signup(pool, config, fetcher).register(uncertain, randomUUID()), {
        code: "signup_pending",
      });
      assert.equal(posts.length, count);
      beforeSend = false;
      const race = input();
      await Promise.allSettled([
        new Signup(pool, config, fetcher).register(race, randomUUID()),
        new Signup(pool, config, fetcher).register(race, randomUUID()),
      ]);
      await new Signup(pool, config, fetcher).register(race, randomUUID());
      const raceSubject = (
        await pool.query("SELECT subject FROM sandbox_identity_users WHERE email=$1", [race.email])
      ).rows[0].subject;
      assert.equal(clients.filter((x) => x.external_id === `wallet-signup:${raceSubject}`).length, 1);
      const bad = input();
      unsafeRole = true;
      const oldCount = posts.length;
      await assert.rejects(new Signup(pool, config, fetcher).register(bad, randomUUID()), {
        code: "signup_unavailable",
      });
      assert.equal(posts.length, oldCount);
      unsafeRole = false;
      for (const state of ["untouched", "uncertain", "archived", "completed"] as const) {
        const data = input(),
          subject = randomUUID();
        await pool.query(
          `INSERT INTO sandbox_identity_users(subject,email,display_name,password_hash,credential_version,active)
        VALUES($1,$2,$3,$4,$5,false)`,
          [subject, data.email, data.name, await hashPassword(data.password), randomUUID()],
        );
        await pool.query(
          `INSERT INTO wallet_signups(subject,enterprise_ref,issuer,provisioner_id,completed)
        VALUES($1,$2,$3,$4,$5)`,
          [subject, enterprise, config.issuer, provisioner, state === "completed"],
        );
        if (state === "uncertain" || state === "archived")
          await pool.query(
            "INSERT INTO wallet_signup_steps VALUES ($1,$2,$3,'/client-registrations','{}',true)",
            [subject, state === "archived" ? "refused-registration:old" : "registration", randomUUID()],
          );
        const before = posts.length,
          signup = new Signup(pool, config, fetcher);
        if (state === "uncertain" || state === "archived")
          await assert.rejects(signup.register(data, randomUUID()), { code: "signup_pending" });
        else await signup.register(data, randomUUID());
        assert.equal(posts.length - before, state === "untouched" ? 4 : 0);
        const {
          rows: [row],
        } = await pool.query(
          `SELECT role_ref,role_assignment_id,active FROM wallet_signups
        JOIN sandbox_identity_users USING(subject) WHERE subject=$1`,
          [subject],
        );
        assert.equal(row.active, state === "untouched");
        assert.equal(row.role_ref, state === "untouched" ? role : null);
        if (state === "untouched") assert.ok(row.role_assignment_id);
      }
      const duplicate = input();
      fail = "/clients";
      const onboarding = new Signup(pool, config, fetcher);
      await assert.rejects(onboarding.register(duplicate, randomUUID()), { code: "signup_pending" });
      const scope = "clients/" + clients.at(-1).id;
      users.push({
        id: randomUUID(),
        scope_ref: scope,
        email: duplicate.email,
        status: "active",
        federation: null,
      });
      const beforeDuplicate = posts.length;
      await assert.rejects(onboarding.register(duplicate, randomUUID()), { code: "signup_conflict" });
      assert.equal(posts.length, beforeDuplicate);
      for (const scenario of [
        { policy: config, rolePermissions: walletSignupPermissions },
        { policy: config, rolePermissions: ["clients.read"] },
        { policy: registrationOnly, rolePermissions: [] },
      ]) {
        const { policy, rolePermissions } = scenario;
        const form = input();
        permissions = rolePermissions;
        const roleConfigured = Boolean(policy.signup?.roleRef);
        const signupFetcher: typeof fetch = (url, init) => {
          if (!roleConfigured) assert.doesNotMatch(String(url), /\/(roles|role-assignments)\b/);
          return fetcher(url, init);
        };
        const signupFlow = new Signup(pool, policy, signupFetcher);
        if (!roleConfigured) {
          fail = "/users";
          await assert.rejects(signupFlow.register(form, randomUUID()), { code: "signup_pending" });
          await assert.rejects(new Signup(pool, config, signupFetcher).register(form, randomUUID()), {
            code: "signup_unavailable",
          });
        }
        const identity = new SandboxPasswordIdentity(
          pool,
          config.issuer!,
          config.identityClientId,
          await loadSigningKey(pool, config.identityKeySecret!),
          config.identityKeySecret!,
        );
        let returnedActor: string | undefined;
        let accountRequests = 0;
        let emptyContext: string | null = null;
        const humanEdge = new Edge(config.baseUrl, async (input, init) => {
          const path = new URL(String(input)).pathname;
          const actor = users.find((user) => user.email === form.email);
          if (path === "/api/oauth/token") {
            const exchange = JSON.parse(String(init?.body));
            assert.equal(exchange.audience, enterprise);
            assert.equal(decodeJwt(exchange.subject_token).sub, actor.federation.external_subject);
            return json({ access_token: "human-fixture", token_type: "Bearer", expires_in: 300 });
          }
          if (path === "/api/client-accounts") {
            accountRequests++;
            assert.equal(new Headers(init?.headers).get("authorization"), "Bearer human-fixture");
            return new Response("{}", {status:403});
          }
          if (path === "/api/me/profile")
            return json({
              principal: { id: actor.id, kind: "user", display_name: form.name, email: form.email },
              workspace: null,
            });
          assert.equal(path, "/api/me/capabilities");
          assert.equal(new Headers(init?.headers).get("authorization"), "Bearer human-fixture");
          return json({
            subject_kind: "user",
            subject: returnedActor ?? actor.id,
            context: roleConfigured ? actor.scope_ref : emptyContext,
            capabilities: roleConfigured ? permissions : [],
          });
        });
        const server = createApp(config, pool, {
          auth: new Auth(pool, humanEdge, identity, config),
          sandboxIdentity: identity,
          signup: signupFlow,
        });
        try {
          const browser = request.agent(server.app);
          const session = await browser.get("/api/session").expect(200);
          const signup = await browser
            .post("/api/auth/signup")
            .set("origin", config.origin)
            .set("x-csrf-token", session.body.csrfToken)
            .send(form)
            .expect(200);
          assert.equal(signup.body.state, "authenticated");
          const accountSession = await browser.get("/api/session").expect(200);
          assert.deepEqual(accountSession.body.capabilities, roleConfigured ? permissions : []);
          assert.equal(accountSession.body.principal.email, form.email);
          await browser.get("/api/accounts").expect(403);
          assert.equal(accountRequests, Number(roleConfigured));
          if (!roleConfigured) {
            await browser.get("/api/auth/totp").expect(200);
            const expired = await pool.query(
              "UPDATE wallet_auth SET payload=jsonb_set(payload,'{accessExpires}','0') WHERE payload->>'subject'=$1",
              [users.at(-1).id],
            );
            assert.equal(expired.rowCount, 1);
            emptyContext = enterprise;
            const renewed = await browser.get("/api/session").expect(200);
            assert.equal(renewed.body.principal.email, form.email);
            returnedActor = randomUUID();
            await browser.get("/api/session").expect(403);
          }
          assert.equal(
            grants.filter((grant) => grant.principal_ref === "users/" + users.at(-1).id).length,
            Number(roleConfigured),
          );
          const saved = await pool.query(
            "SELECT completed, role_ref, role_assignment_id FROM wallet_signups WHERE actor_id=$1",
            [users.at(-1).id],
          );
          assert.equal(saved.rows[0].completed, true);
          assert.equal(saved.rows[0].role_ref, policy.signup!.roleRef);
          assert.equal(Boolean(saved.rows[0].role_assignment_id), roleConfigured);
          if (roleConfigured) {
            const grant = grants.find(({ id }) => id === saved.rows[0].role_assignment_id);
            assert.equal(grant.role_ref, role);
            assert.equal(grant.scope_ref, users.at(-1).scope_ref);
            assert.equal(grant.scope_anchor_kind, "explicit");
            assert.equal(grant.scope_propagation, "subtree");
          }
        } finally {
          server.close();
        }
      }
      const ip = randomUUID();
      for (let i = 0; i < 5; i++)
        await assert.rejects(
          new Signup(pool, config, fetcher).register({ ...race, password: "wrong-password" }, ip),
          { code: "signup_conflict" },
        );
      await assert.rejects(new Signup(pool, config, fetcher).register(race, ip), { code: "rate_limited" });
    } finally {
      await pool.end();
      try {
        await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      } finally {
        await admin.end();
      }
    }
  },
);
