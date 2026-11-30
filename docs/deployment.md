# ProjectSpodOne deployment and maintenance

This app retains the reference's Node/Express and Postgres architecture. A
static-only upload cannot provide its sessions, password identity or BFF.
The user authorized separate free Render hosting. The local build itself does not create cloud resources.

## Current resources

- Portal: https://b2b2x-client-gen-1.onrender.com.
- [ProjectSpodOne service](https://dashboard.render.com/web/srv-dbugmugm7kps73cbo3f0)
  → Events/Logs: deploy state and sanitized runtime diagnostics.
- [Environment](https://dashboard.render.com/web/srv-dbugmugm7kps73cbo3f0/env):
  holds the database, session and Sandbox identity configuration verified on 2026-11-24.
- [Settings](https://dashboard.render.com/web/srv-dbugmugm7kps73cbo3f0/settings):
  private repository `sspodin90/b2b2x-client-gen-1`, root directory unchanged,
  branch `main`, automatic deployment on commit, Free plan, Frankfurt.
- [Shared free Postgres instance](https://dashboard.render.com/d/dpg-dbtn1hdckfvc738sqoj0-a)
  → Connections/Networking: separate logical database `projectspodone` and
  restricted role `projectspodone_app`; external allowlist restored to empty.
  The instance expires on 2026-12-16. Keep identity data and its wrapping secret
  backed up separately before a database lifecycle change.

`render.yaml` is a maintenance template for the existing service. Reconcile
runtime settings with the actual service and preserve the stored database/session
and identity encryption secrets during recovery. Documentation-only evidence
commits use the supported `[skip render]` phrase; normal code pushes deploy
automatically.

## Reprovisioning checklist

For a separately authorized fresh Node hosting deployment:

1. Create a dedicated service and isolated logical Postgres database/user; do not retarget the example
   wallet or share its issuer/signing key. The existing free Postgres instance is
   shared because Render allows one per workspace; it expires on 2026-12-16.
2. Install with `npm ci --include=dev`; build with `npm run build`.
3. Supply the dedicated database, random persistent session/encryption secrets,
   and `B2B2X_ENABLED=false`. Start with
   `npm run db:migrate && npm start`.
4. Check `/health`, `/idp/.well-known/openid-configuration` and `/idp/jwks` at the
   actual HTTPS origin. Record the origin; set its canonical and social metadata
   before publication. No origin from the example is advertised in this app.
5. Register `{actual-origin}/idp` with client ID `projectspodone-wallet` in the
   new enterprise. Provision two password subjects and their distinct
   Client-scoped Human Actors, roles and explicit issuer/subject bindings.
   Use private stdin for `npm run idp:users`; never expose provisioning on HTTP.
6. Set the new enterprise audience and enable business integration after
   readback. Verify both users' accounts, isolation, MFA and logout.

Browser routes include `/login`, `/register`, `/`, `/accounts`,
`/accounts/:id`, `/history`, `/address-book`, `/profile` and `/help`.
Legacy `/settings` redirects signed-in users to their profile. Login,
registration and contextual help are public. Registration submission is
disabled by default. Password reset uses the private operator workflow.

## Database upgrade

The startup migration upgrades the previous ProjectSpodOne schema in place
and initializes the wallet format marker. Existing password users, sessions,
payment intents and signing keys are retained. Use the dedicated project
database and its existing encryption secret.

## Optional self-registration

Configure `SIGNUP_CLIENT_ID` and `SIGNUP_CLIENT_SECRET` for a dedicated
Enterprise Service Account with an explicit subtree grant for `clients.read`,
`clients.create`, `users.read`, `users.create` and `users.manage`. For a
Client-scoped role assignment, also grant `roles.read`, `role_assignments.read`
and `role_assignments.create` and set `SIGNUP_ROLE_REF=roles/{uuid}`. Omitting
the role gives the new customer access to their profile and security settings.

For a full wallet role, run `npm run signup:role:sync` with
the target Enterprise audience configured and an authorized administrator
bearer token on stdin. The command reads back the role and prints its reference.
Keep the administrator credential separate from the signup Service Account.
Set `SIGNUP_ENABLED=true` after verifying the Service Account permissions.
Check signup, sign-in and a retry with the same details. For interrupted
attempts from the previous release, see [registration recovery](../integration/identity.md#recover-an-interrupted-registration).

## Issue a verification link

An authorized Enterprise operator can run the compiled
`npm run verification:issue -- https://b2b2x-client-gen-1.onrender.com`
with a private JSON document on stdin. Provide the Sandbox bearer token as
`bearer` and the intended `client_id`, `applicant_type`, and ISO country
code within `request`. Some company cases also require `legal_form`.
The BFF checks the operator's Enterprise and Client before publishing the
encrypted link for the intended customer. This workflow uses a bearer with
the appropriate verification and Client read permissions.

## Smoke checks

Smoke checks: `GET /health` returns 200 only when the database schema is ready;
`GET /history` serves the SPA and redirects guests to login;
`GET /api/accounts` rejects guests. `/api/unknown` and missing assets return
JSON 404 rather than SPA success. Compare JWKS and an existing human session
before/after redeployment to verify durability. Financial previews and executed
operations require separate sandbox readiness and settlement checks.
