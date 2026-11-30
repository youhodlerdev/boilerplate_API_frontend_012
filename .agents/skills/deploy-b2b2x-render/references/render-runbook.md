# Render runbook

## Current topology and dashboard navigation

One Node web service serves `dist/frontend/`, `/api` and `/idp`; Postgres stores sessions and embedded identity state. Use one root npm package/lockfile, `backend/`, `frontend/` and pure `shared/` validation. No Static Site, laptop service or tunnel is required.

For this repository, the verified resources are below. Reconcile them before use; for another project discover its IDs rather than copying these. Always give the user the relevant direct link **and** navigation path when describing a Render action.

| Need | Dashboard location | What to inspect/change |
| --- | --- | --- |
| Project and resources | [B2B2x-client project](https://dashboard.render.com/project/prj-dbr4nvoae00c73eitu5g) → selected environment | Existing web service/database; avoid duplicates. |
| Environment values | [ProjectSpodOne → Environment](https://dashboard.render.com/web/srv-dbugmugm7kps73cbo3f0/env) | Edit the named variable; save/redeploy when needed. Preserve existing secrets. |
| Git branch and auto-deploy | [ProjectSpodOne → Settings](https://dashboard.render.com/web/srv-dbugmugm7kps73cbo3f0/settings) | Linked repository, branch `main`, automatic deploy on commit. Root Directory remains repository root. |
| Rollout status | [ProjectSpodOne service](https://dashboard.render.com/web/srv-dbugmugm7kps73cbo3f0) → Events → latest deploy | Expected commit, build/start errors and final Live state; manual deploy only when necessary. |
| Runtime diagnostics | Same service → Logs | Startup migrations, listening port, sanitized errors. Do not expose env/token payloads. |
| Infrastructure sync | [Dashboard](https://dashboard.render.com/) → Blueprints → connected Blueprint | YAML path, branch, Auto Sync, preview changes before Sync. This is separate from code auto-deploy. |
| Database connection/access | [b2b2x-client-db](https://dashboard.render.com/d/dpg-dbtn1hdckfvc738sqoj0-a) → Info/Connections; Settings/Networking | Internal URL for Render; external URL and temporary operator IP for an approved one-time task. Inspect expiry/backups. |

Menu labels can change. If a subpage moved, open the resource root and identify the current tab; do not guess a new resource URL. Link secrets pages without displaying their values.

## Access and preflight

Prefer a connected Render tool, authenticated CLI or dashboard. The ignored mode-0600 `.env.render.local` may hold `RENDER_API_KEY` for the **operator**, not the app. Load it with Node `--env-file`, not shell sourcing, and send it only to the official Render API. Never print full env responses or put the key in command arguments, Git, the app env or chat. Preserve local credentials when cleaning obsolete runtime env files.

List current services/databases, repo linkage, branch, env key names, deploy commit and Blueprint settings. A Render token does not grant private GitHub repo access. Reuse this repository's existing `origin`; do not initialize Git or create a replacement repo. Run `npm ci --include=dev`, `npm test`, `npm run build`, and explicit database tests with a disposable database when available. Run `npm run contract:check` separately to validate today's public contract; network failure is not permission to use an old export as current.

## Fresh deployment

Use [the free Blueprint starter](../assets/render.yaml) only after adapting resource names, selected enterprise, region and branch. Inspect current [free limits](https://render.com/docs/free) and the resource estimate. Free web services sleep; free database expiry affects identity data as well as sessions. Do not promise permanent free storage. This project's database was observed to expire on **2026-12-16**; recheck the actual resource and preserve data plus its separate wrapping secret before replacement.

In Dashboard → **New → Blueprint**, connect the authorized repository, select its branch and YAML file, review the resources and create within the user's scope. A configuration-only request ends with reviewed files, not this action. The root/free Blueprints currently bootstrap `B2B2X_ENABLED=false`; this obtains the actual HTTPS origin before provider registration.

Build command: `npm ci --include=dev && npm run build`.
Start command: `npm run db:migrate && npm start`.
Health path: `/health`. `.node-version` pins Node. The compiled Express server binds `0.0.0.0:$PORT`, serves UI and API, and uses `RENDER_EXTERNAL_URL` as its public origin. Do not deploy Vite dev/preview. Migrations must be repeatable, use only Postgres, exit on failure, and finish before listening.

Use the internal database connection string for the service in the same region. Keep `ipAllowList: []` initially. The filesystem is ephemeral; do not store identities/sessions/keys in files. A laptop cannot use the internal database hostname. An approved one-time provisioning task may use the external URL with only the operator's current IP temporarily allowed, restoring the prior rules immediately afterwards; never open `0.0.0.0/0`.

## Runtime environment

| Variable | Value / lifecycle |
| --- | --- |
| `NODE_ENV` | `production` |
| `B2B2X_ENABLED` | `false` only for initial bootstrap; `true` after verified registration |
| `B2B2X_BASE_URL` | `https://b2b2x-sandbox.youhodler.com/api` for this test IdP |
| `B2B2X_FEDERATION_AUDIENCE` | `enterprises/{actual enterprise UUID}`; do not retarget a working wallet implicitly |
| `IDP_CLIENT_ID` | Exact registered provider client ID; ProjectSpodOne uses `projectspodone-wallet` |
| `SIGNUP_ENABLED` | Enable after verifying the signup permissions |
| `SIGNUP_CLIENT_ID` / `SIGNUP_CLIENT_SECRET` | Dedicated Service Account for the selected Enterprise |
| `SIGNUP_ROLE_REF` | Optional Enterprise role granted at the new Client scope. [Required grants](../../../../docs/deployment.md#optional-self-registration) |
| `DATABASE_URL` | Existing internal Postgres connection string; secret |
| `SESSION_SECRET` | Stable generated secret, at least 32 characters |
| `IDP_KEY_ENCRYPTION_SECRET` | Stable generated secret, at least 32 characters; encrypts persistent identity keys/factors |

Render supplies `PORT` and `RENDER_EXTERNAL_URL`. Set `APP_ORIGIN` only for an intentional custom origin. No secrets in `VITE_*`. Do not restore Kratos/tunnel/old issuer variables or `IDP_BOOTSTRAP` recipes. Current registration and provisioning are in [embedded identity](embedded-sandbox-identity.md).

Before editing env, compare actual config to the intended delta. An API full-list update replaces omitted entries: preserve untouched values without printing them. Do not rotate signing-key wrapping/session secrets or database URLs during cleanup or refactors. Wrong wrapping keys must fail startup, never create replacement identities.

## Existing service and automatic deployment

For this project `main` commit auto-deploy is enabled. See `docs/deployment.md` for the current service and pending identity configuration. These controls are independent. A code push can deploy without applying YAML env changes. Conversely, syncing a bootstrap Blueprint can reset `B2B2X_ENABLED` to false. Inspect a Blueprint diff before applying it and reconcile live enabled state; do not enable Auto Sync blindly or push a second deployment to hide a configuration mismatch.

Keep Root Directory at repository root after moving code into `backend/` and `frontend/`: scripts/lockfile/Blueprint remain there. The app's root scripts select the correct build/start paths. Wait for the exact pushed commit to become Live, not just any recent successful deploy. Inspect build versus runtime failures before retrying. Existing sessions and JWKS should survive a normal redeploy. The ProjectSpodOne migration is additive. For optional registration, follow the setup in docs/deployment.md.

## Activation, verification and cleanup

Follow the provisioning skill from the compliance account through hosted administrator access, Clients/roles, verification and explicit customer federation. The agent performs authorized setup using available access instead of requiring the user to relay instructions to another team. Request only the unavailable account/login or specific missing input.

Check `/health` 200, actual HTML/assets and SPA deep links. Discovery/JWKS must match the actual origin and retain stable keys. Enable business access only when required registration/readback is complete. Verify both human logins, own accounts, cross-client denial, CSRF, logout, real TOTP when in scope, and requested financial operations separately. A preview or pending review is not settlement.

Record exact revision, actual env key names (no values for secrets), verification results and blockers in `integration-status.md`. Restore temporary database networking, revoke setup service credentials and remove transient credential/cookie files. Keep the stable Render operator credential separate. Back up database and wrapping secret securely before a database lifecycle change. Never roll back code across identity modes without reviewing its matching config/data requirements.
