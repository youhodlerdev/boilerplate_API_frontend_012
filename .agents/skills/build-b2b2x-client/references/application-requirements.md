# Application requirements

These are code requirements, not a local environment setup checklist. This project already runs on Render with Sandbox APIs: preserve that hosted runtime. Local startup remains optional for code development/debugging, never an onboarding prerequisite. New application scaffolding applies only to an explicitly requested separate app. They are instructions for the coding agent, not commands to paste into an empty shell.

Build and verify a client-facing B2B2X application that deploys on Render.com.
Read integration/ and the integration-pack reference first. Implement the application, not just a plan.

Inputs and scope:

- Use the supplied API/identity contract. Reuse the reference workflows for
  customer self-registration, sign-in, account balances, paginated operation
  history, and logout against the real API.
- Design the new wallet's public and authenticated screens for its own brand.
  Check that layouts, color and type, component styling, icons or artwork,
  and link previews make the new app visually distinct from this reference.
- Produce a short screen → BFF route → upstream operation → capability mapping.
- Write integration-status.md: list missing inputs, the owner of each missing
  item, and whether only hosting or also live integration can be verified.
- Do not invent upstream endpoints, login flows, credentials, or response shapes.
  Report missing integration inputs precisely. Do not return fake successful data.
- No private repository or registry access is available. Use public npm packages;
  do not import @yh/*, @youtoken/*, @ui-andaria/* or private git dependencies.

Project and deployment:

- Use one repository and one root package.json with npm and package-lock.json.
- Build React + TypeScript with Vite; use Node + Express for the BFF. Use the
  official React/TypeScript generator and verify its current options first.
- Preserve .agents/, .claude/, AGENTS.md, CLAUDE.md, and integration/. If the
  generator needs an empty directory, generate in a temporary directory and
  move app files into this root deliberately. Keep one root package/lockfile.
- Organize browser code/assets under frontend/, server/auth/migrations under backend/,
  and only browser-safe pure validation under shared/. Keep one root package and lockfile.
  The frontend must not import backend modules or secrets.
- Keep upstream HTTP and response validation in a small server-side adapter.
  Generate local types from the provided OpenAPI if useful. Types alone are
  not runtime validation. Internal SDKs are not required.
- npm run build must output dist/frontend/ and dist/backend/. npm start must run
  node dist/backend/index.js, serving both the UI assets and /api routes.
- In production bind the HTTP server to 0.0.0.0 and process.env.PORT.
  Implement GET /health: return 200 with {"status":"ok"} when the server and
  session database are ready, otherwise 503. No login, secrets, or upstream
  IdP/API calls in this health check.
- Serve SPA index.html for browser navigation, but never turn unknown /api,
  auth callback, or asset requests into a misleading HTML success response.
- Use a maintained Postgres-backed session store. Create its schema with a
  repeatable npm run db:migrate command. Do not store sessions in a JSON file,
  local SQLite database, or an in-process map in the deployed app.
- Migrations must use the compiled output and DATABASE_URL, fail nonzero on
  error, and close connections on completion. They must not start the HTTP
  server or require B2B2X credentials. Keep runtime configuration and database
  connections out of build-time module evaluation.
- Create root scripts: dev, build, start, db:migrate, typecheck, test, test:e2e.
  npm test is the unit/adapter suite and needs no database or credentials.
  Keep database and live browser tests explicit; document their prerequisites.
  Pin a tested Node 24 patch in .node-version and commit the dependency lockfile.
- Keep .env.example as a variable reference, .gitignore, and a concise README with build,
  migration, and smoke-test commands. Leave Render resource configuration to
  the deployment step; the build must not create cloud resources.
- Ignore node_modules, dist, .env, and .env.* except .env.example before the
  first commit. Render uses its managed process environment. Document optional local env loading, but never require it for hosted onboarding.

Configuration and identity:

- Implement NODE_ENV, PORT, DATABASE_URL, SESSION_SECRET, B2B2X_BASE_URL,
  B2B2X_ENABLED, and APP_ORIGIN. APP_ORIGIN defaults to Render's
  RENDER_EXTERNAL_URL; use an explicit origin for an intentional custom domain.
- With B2B2X_ENABLED=false, serve the app shell and health endpoint, disable
  login/business calls, and show 'Integration not configured'. No demo balances.
  This allows the first deploy to obtain the URL required for registration.
- Parse the flag strictly: the string "false" must not become truthy. Disabled
  business routes return 503 JSON with code integration_not_configured.
  Do not construct the live auth/API client or require its credentials in this
  mode. Keep any configured, verified registration endpoints reachable.
- With B2B2X_ENABLED=true, validate the required identity/API configuration
  before serving business requests; never silently fall back to fixtures.
- Add and document the auth environment variables actually required by the
  supplied identity protocol. Do not assume generic OIDC settings alone are
  enough for B2B2X federation. List each variable's owner, format, secret status,
  and when it becomes required. Supply registration-dependent secrets
  after the deployment URL exists; do not block that deploy on creation-time prompts
  for credentials that cannot be issued until the hostname exists.
- Store upstream tokens server-side, isolated per user. Use an opaque HttpOnly,
  Secure session cookie with appropriate SameSite and CSRF protections.
  Configure proxy trust for Render's HTTPS termination so secure cookies work.
- Follow the supplied session expiry/refresh/revocation rules. Clear the local
  session and user-specific UI state on logout. Never replace a denied human
  call with an Enterprise-wide service credential.
- Keep credentials out of VITE_* variables, frontend bundles, logs, and fixtures.

API and product behavior:

- Browser requests go to same-origin /api; only the BFF calls public Edge HTTP.
  Never call internal services, databases, provider APIs, or forge x-yh-* headers.
- Resolve permitted Client/Client Account context from the authenticated user.
  A browser-provided account ID is not authorization. Test cross-client denial.
- Preserve exact decimal strings and the paired money wire shape
  {"value":"100","currency":"USD"}. Do not use floating-point money arithmetic.
- Handle loading, empty, denied, expired-session, and upstream-error states.
  Support mobile layouts, keyboard navigation, and the supplied brand/language.
- If the brief includes one financial action, implement availability, preview,
  fees, approval/MFA, submission, and authoritative operation status. Preserve
  idempotency across retries of the same intent and reconcile unknown outcomes.
  An accepted request is not proof of settlement.
- Do not add a new identity provider, chart system, WebSocket layer, or framework
  unless the selected integration needs it.

Verification:

- Install from a clean lockfile without private registry credentials. Check
  transitive dependencies as well as direct dependencies.
- Run typecheck, meaningful adapter/session tests, and a production build.
  Test fixtures may be used in automated tests, never as deployed business data.
- These first checks must work without DATABASE_URL or identity secrets. If no
  database is available, explicitly defer runtime/database checks until Render.
- Verify /health, SPA deep links, static assets and API errors on the hosted app.
  Do not provision a local database/runtime for enterprise onboarding. Database
  test suites are separate code checks when needed for an implementation change;
  never point destructive tests at the live Render database.
- Write a deployment handoff listing the actual login/callback/registration
  paths, env inputs, one SPA deep link, and one protected /api read to smoke-test.
- With authorized Sandbox access, test signup → login → balances → history →
  logout. Cover cross-client denial and session cleanup in automated tests.
  Verify live cross-client denial when an authorized second Client is available.
- Finish with changed files, check results, deployment commands, and exact
  remaining integration inputs. Do not claim an unrun live test passed.


Guest route boundary: only sign-in, explicitly enabled customer registration and contextual sign-in help belong in the public layout. Connection/settings, accounts, history and address book require an authenticated session even on a direct URL or reload. Do not expose a connection diagnostics page as a public exception. Guest help/banner links must lead to public help or login, not protected settings. Include `/settings` and `/address-book` in direct-navigation regression checks.

This project supports only English and Spanish, with English as both initial and fallback language. Migrate removed/unsupported saved locale preferences to English while preserving Spanish. Use English source keys and labels; preserve machine API codes when changing localization. Do not reintroduce a Russian dictionary or selector option without a new user request.


### Wallet audit and link previews

Check conversion, transfer, withdrawal and funding prerequisites separately: real capabilities, available balance, a second owned account, compatible active recipients, and account-specific route readiness. Empty catalogs or balances need actionable UI copy, and refreshing funding details must also refresh route readiness. A successful read or nonbinding preview does not prove execution or settlement; record each unverified stage and its blocker.

Provide crawler-readable title, description, canonical and Open Graph/Twitter metadata in initial HTML, with an absolute public raster preview URL and no account data. Keep runtime EN/ES metadata consistent with the static English default. Verify the built HTML and public image content type/dimensions after deployment; update canonical and preview URLs when the public origin changes.


### Open customer signup

Reuse the existing embedded issuer and keep enrollment-aware TOTP. Public input must not select scope, subject, role or privileges. Persist normalized unique email reservations (the name is a non-unique display name; sign-in is by email only), inactive identity, pinned target configuration and each immutable outbound request/idempotency key before sending. Serialize concurrent attempts across instances. Journal the Client, first user, optional scoped role assignment and federation binding as separate public API operations. Reconcile each attempted step before continuing. Activate the local identity only after confirming the binding. Completed retries use ordinary human login and preserve passwords, factors and deactivations. Keep service credentials server-side. Test lost requests and responses, restarts, concurrent duplicates, role/scope injection and TOTP preservation. Follow the [wallet recovery procedure](../../../../integration/identity.md#recover-an-interrupted-registration) for permanent refusals and partially completed legacy signups.
