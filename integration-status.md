# MoliPagos wallet integration status

Updated 2026-11-30. **Hosted portal: https://b2b2x-client-gen-1.onrender.com**.

## MoliPagos Frond 0.7 sync on 2026-11-30

- Ported the reference branch `frond-0.7` through `ee229d68bbc694581545f63a41c89505ec61a1b0` from the previous sync at `a0c7fe5`. The account view now updates its valuation when quotes expire. Additional readers share the running balance and price refresh timers.
- Frond core and React are pinned to 0.7.0. The local devtools hub identifies this wallet as `molipagos-wallet`. Passwords and authenticator setup keys are redacted in graph diagnostics. PostHog delivery requires provider configuration.
- Verified locally with a clean lockfile install, typechecking, a production build, 225 unit and HTTP tests, and the checksums of all 20 locked skills. Total production JavaScript and CSS grew from 530 kB to 538 kB using gzip level 6. The Render deployment records below refer to earlier releases.
- All 38 desktop and mobile browser checks passed on each of the production and development builds. In the quote refresh scenario, the displayed value of 2 BTC changed from 20 USD to 60 USD when the fixture price changed, with the account page still open.

## MoliPagos reference sync on 2026-11-25

- Integrated reference `main` through `a0c7fe572c81fe0037916891d0248259fcaa0c6e`
  from the previous runtime base `6ca28e0`. The shared skills from `172b105`
  were already present. The wallet now supports agreement review, per-operation
  TOTP, customer KYC status, updated crypto and fiat asset discovery, fiat
  deposit details, history and profile access based on effective permissions.
- Registration follows the reference wallet workflow. The BFF creates the
  Client and first user, assigns a role when configured and binds the identity.
  Completed accounts are preserved. Pending legacy requests are flagged for
  reconciliation. The ProjectSpodOne Service Account last verified on November
  24 had only `clients.register`. Its grants need updating before this revision
  can register customers on Render. [Required permissions](docs/deployment.md#optional-self-registration)
- The merged platform decision puts registration and its optional customer
  grant in the wallet. Customer self-service KYC uses a separate
  `kyc.start_own` permission. Its Edge and KYC rollout remains unverified for
  this wallet. [Registration decision](https://github.com/YouToken/b2b2x-mono/pull/889)
  and [KYC proposal](https://github.com/YouToken/b2b2x-mono/pull/895).
- A lockfile install, TypeScript checks, production build, 209 unit/HTTP tests
  and four PostgreSQL tests passed. The database tests used an isolated PostgreSQL
  17 container and fixture Edge responses for registration, recovery, session
  renewal and account isolation.
- All 36 desktop and mobile browser checks passed. The nested cancellation
  dialog also passed 12 repeated desktop/mobile checks that Escape closes
  the confirmation and keeps the transaction details open.
- The public OpenAPI check resolved 1,617 references across 163 paths. It
  validated agreement receipts with the server-supplied acceptance timestamp,
  deposit discovery, conversion previews and wallet-managed signup operations.
- Total compressed JavaScript and CSS increased from 490 kB to 529 kB. The
  agreement reader and its Markdown renderer load when the dialog opens.
- The local Sandbox preview served MoliPagos and proxied the existing Render
  service's public status with `integration: configured`, `sessions: true`
  and `signup: true`. The new backend was tested locally. The deployment
  records below describe earlier releases.

## ProjectSpodOne self-registration on Render on 2026-11-24

- After [Sandbox rollout PR #917](https://github.com/YouToken/b2b2x-mono/pull/917),
  initialized the platform-managed Customer and Signup Provisioner roles at
  ProjectSpodOne scope. Verified that the dedicated Signup Provisioner key
  grants only `clients.register`. It expires on 2027-02-22.
- Render deploy `dep-dc2scfu7bikc739j33j0` enabled registration with the
  three `SIGNUP_*` variables. Health, sessions, and the existing identity
  signing key passed readback.
- Live registration created a synthetic Sandbox customer and one default
  account. Verified sign-in, sign-out, denial of a different Client's account
  and a same-details retry that returned the original account.
- Revoked the one-day role bootstrap key and verified its token exchange
  returned 401. Removed both local API-key copies.

## ProjectSpodOne login on Render on 2026-11-24

- Restored the existing service's database, session and embedded identity
  configuration. Registered the current Render issuer for ProjectSpodOne and
  verified explicit subject bindings for both existing test Clients. Their
  accounts and Client-scoped permissions were retained.
- Deploy `dep-dc2qmcivcj2c73aosgf0` enabled the Sandbox integration.
  Both users signed in with their existing passwords and could read their own
  accounts, balances and history. Cross-Client account reads returned 404.
  Sign-out revoked account access. Both login fields accepted input in Chrome.
- The temporary setup key was revoked. A subsequent token request returned
  401 and the local copy was deleted.

## MoliPagos branding on 2026-11-24

- Updated the wallet UI, site links, localized metadata and link preview for
  [MoliPagos](https://www.molipagos.com/).
- The local production build, 188 unit tests and 30 desktop/mobile browser
  scenarios passed. Visual checks covered the sign-in screen down to 320 px,
  the signed-in overview with test data and Spanish language persistence.
- ProjectSpodOne remains the existing Sandbox enterprise and federation
  configuration. A MoliPagos enterprise and wallet domain are pending
  dedicated integration inputs.
- Imported 14 shared application and contract skills from reference commit
  `172b105`, with their canonical sources and Claude skill links.

## Reference sync on 2026-11-24

- Synced the wallet from reference `main` at `6ca28e0`, including Frond data
  loading, navigation, portfolio and asset views, profile/verification, deposit
  and withdrawal flows, and optional Enterprise API registration. ProjectSpodOne
  keeps its own branding, origin, issuer, Client scope and browser namespaces.
- The format-2 migration upgrades the prior ProjectSpodOne schema in place.
  Disposable Postgres checks preserved existing users, sessions and the signing
  key, and covered registration retries, isolation and authentication.
- The published OpenAPI on this date still contains 163 paths and 1,617 resolved
  references. Conversion preview and deposit discovery contract checks passed.
  The export omits `POST /client-registrations` and `/kyc/me/sessions`.
  Their adapters were exercised against test fixtures and need live Sandbox
  verification. [Published OpenAPI](https://business-api-docs.youhodler.com/openapi.json)
- The replacement Render service tracks `main` with auto-deploy enabled.
  Before this update, `/health` returned 503 and `/api/status` reported
  `not_configured`. The service lacks the database, session and identity
  environment settings. Enabling registration also requires a ProjectSpodOne
  Signup Provisioner and registration API availability in its Sandbox.

## Previous reference update and replacement hosting

- Compared the original wallet baseline (`d7d707a`) with reference revision
  `8a51c26` and integrated the deposit discovery changes. The account overview
  lists available fiat and crypto assets independently of balances. Customers
  can read usable existing deposit details with the corresponding permissions.
  Public self-registration requires separate Sandbox provisioning.
- The public OpenAPI export validated 163 paths, 1,617 references and the deposit
  discovery response examples. Production build, 83 unit tests and six desktop
  and mobile browser checks passed.
- Render service `srv-dbugmugm7kps73cbo3f0` tracks this repository's `main`.
  On 2026-11-18 the previous service returned 404. Its replacement had an empty
  environment configuration, `/health` returned 503, and `/api/status` reported
  `not_configured`. Pending live work includes restoring Postgres and embedded
  identity settings and registering the new issuer with the existing Clients.
- Commit `a3474120319b2b76f67d4aef0d40b15ea0c10574` became Live on Render at
  02:55:35 UTC as deploy `dep-dbuh6ve0tbcc73cuapa0`. The login HTML, updated
  JavaScript bundle and social preview returned 200. The live deposit API and
  customer sign-in are pending Sandbox integration. Local browser fixtures
  exercised deposit data and account views.

The previous deployment evidence below is from 2026-11-17.

## Enterprise evidence

- Backend: `https://b2b2x-sandbox.youhodler.com/api`.
- Enterprise: `265297d0-ec14-4d8e-befd-530d80097939`, legal name ProjectSpodOne.
- All 249 registry entries reconciled across three pages before admission.
- Registration CH confirmed; booking entity YouHodler Demo Operator (CH).
- Seven services provisioned: custody, conversion, crypto/fiat deposits,
  crypto/fiat withdrawals, internal transfers. Platform 10 bps, enterprise 0 bps.
- Hosted first-access receipt confirmed sent. Administrator
  `sergey+projectspodone+sandbox@youhodler.com` signed in; principal and own
  enterprise scope verified in the console.
- Primary Client `6cff6221-82c0-4c40-863f-743ebbabd421`, active account
  `434fa301-0351-49bc-95d7-738fcd8f6d9a`.
- Secondary Client `664a4c4d-29d2-4621-9136-aa08698cfa58`, active account
  `eddc532b-e380-4a69-8a00-cdf82f30de3c`.
- Enterprise KYB not started; both Clients not verified. No funding or financial
  operation has been submitted.

## Application and verification

- Independent design: warm light login composition, custom P monogram, cobalt
  card illustration, navy sidebar, workspace header, redesigned account overview
  and task list. This is structurally different from the supplied reference.
- React/Vite frontend and Express BFF with exact decimal balances, family history
  cursors, own-account checks, CSRF, Postgres sessions and embedded password/TOTP.
- Dedicated cookie/client-ID/preference/broadcast namespaces; no example
  credentials, audience, issuer, database state or deployment identity copied.
- Node 24.14.0; public lockfile installation passed.
- Typecheck and production build passed.
- 80 unit/adapter/crypto/localization tests passed.
- Two real disposable-Postgres suites passed: repeatable migrations, two-user
  isolation, CSRF, refresh recovery/concurrency, persistence, password reset,
  TOTP and logout. Upstream was test-only in these local suites.
- Public contract checked fresh: 163 paths, 1,617 references, preview compatible.
- Compiled server checked on a non-default port: HTML/deep link 200, disabled
  business API 503, unknown API/assets 404, missing-database health 503.
- Both real hosted password logins, own-account reads, cross-Client denial,
  logout and session/key durability passed; see live evidence below.

## Hosting plan

The user authorized a separate free Render service and publication to the
existing private `sspodin90/b2b2x-client-gen-1` repository. Render permits one
free Postgres instance per workspace. The existing instance hosts a separate
logical database with a separate restricted role for ProjectSpodOne; the
reference wallet's database, signing key, session secret and application are
preserved. The instance expires on 2026-12-16. No paid plan is authorized.

## Hosted bootstrap and identity readback

- Service: https://projectspodone.onrender.com, Render
  `srv-dbu4uc9srm7s73ekgedg`, Free, Frankfurt, repository branch `main`.
- First deploy `dep-dbu4ucpsrm7s73ekgfig` became Live at 12:58:18 UTC,
  commit `f4c7afb1f96edc8f4c665f63063f67e85956d58b`.
- `/health` returned 200. Public discovery/JWKS returned 200 with issuer
  `https://projectspodone.onrender.com/idp`; no private key material published.
- Dedicated logical database `projectspodone`, restricted role
  `projectspodone_app`. Original external network allowlist restored.
- Provider `9de9c126-b40e-4c49-ab1f-9c0f87b14a06`, active; client ID
  `projectspodone-wallet`; JIT and verified-email linking disabled.
- Primary Human Actor `f143404b-fa3a-4f7b-87b9-3970e32e5055`, Client-local role
  `f8c1ba40-50da-4193-af85-932c885c29af`.
- Secondary Human Actor `5af61145-b3d7-4e26-bb3d-2c8292fdb8f2`, Client-local role
  `40d6d7d7-58fa-4794-96a2-d37ccd3dd252`.
- Both password subjects and explicit issuer/subject bindings read back. Customer
  roles permit only own-Client account/balance/history/payment-detail reads; no
  financial execution, administrator or simulator permissions.
- Setup key `db775cd3-34fd-4e2e-a6e7-6a297c2da53a` revoked. A subsequent
  client-credentials request returned 401; local setup credential removed.
- `B2B2X_ENABLED=true` is active. Only the new service's eight expected runtime
  variables are configured; secrets are held in Render Environment.

## Final live verification

- Final application commit `415b3c45f60a0cf3aef303cf8a1f4cc285c023f0` deployed as
  `dep-dbu55du7bikc739m3t9g`, status Live, trigger `new_commit`.
- Both password users authenticated as their explicit Client-scoped Human Actor.
  Each saw exactly its own active account, empty real balances and all four
  history families. No demo business values were supplied.
- Cross-Client balance/history reads returned 404 in both directions. Missing
  CSRF returned 403, invalid password 401, anonymous reads 401, and secondary
  logout revoked account access (401).
- Production cookies use the dedicated `__Host-projectspodone.sid` name with
  Secure, HttpOnly and SameSite=Lax.
- The pre-deployment primary session still read its own account after the final
  application deployment became Live. JWKS retained the same key ID.
- Browser checks passed for login, account overview, accounts, history, address
  book, settings and logout. Guests opening `/accounts`, `/history`, `/settings`
  or `/address-book` were redirected to `/login` without private navigation.
- Mobile checks at 390 px passed without horizontal overflow; the navigation
  drawer opens/closes and exposes the workspace links. English/Spanish changes
  and reload persistence passed. The final overview balances the real account
  card with sign-in settings and a separate three-column task area.
- Canonical and social URLs point at the actual origin. The public branded JPEG
  returned 200 with image/jpeg and is 1200 × 630; no account data is in metadata.
- TOTP cryptography/lifecycle is covered by the local database suites. The live
  authenticator entry point was inspected; no agent-owned factor was enrolled.
- Enterprise KYB and both Client verifications remain incomplete. This delivery
  grants customer viewing access only. Funding, transfers, conversions, payouts
  and settlement were not executed or represented as verified.
- No paid Render resources were created. The new app has a separate logical
  database, restricted database role, provider, subjects, cookies and keys. The
  reference app was not retargeted. Physical Postgres capacity and its expiry
  on 2026-12-16 are shared.

Private resumable receipts, verification details and the two customer login
credentials are kept only under ignored `.local/` with restricted file modes.
The temporary setup credential was revoked and its local file deleted. The
final documentation-only commit uses `[skip render]`; the application revision
above remains the verified deployed source. Code auto-deploy remains enabled.
