# ProjectSpodOne acceptance checks

Completed deterministic/local checks belong in `integration-status.md`.
Live user credentials and fixtures belong only in protected ignored operator
storage. Do not treat reference-enterprise results as evidence for this one.

After provisioning and dedicated hosting:

1. Sign in as each of two separately bound Human Actors; check the principal and
   own Client mapping. Each sees only its own Client Accounts.
2. Request the other Client's account, balances, history and wallet reads; verify
   refusal. Check this again after logout and after a service restart.
3. Verify wrong password, missing CSRF and anonymous reads are refused. Enroll
   TOTP as the intended user; confirm password-only requests cannot access data.
4. Check refresh rotation/concurrency, session durability and signing-key reuse.
5. Check exact available, held and total decimal strings; empty accounts stay
   empty. Read history with independent cursors per operation family.
6. Test desktop/mobile navigation, EN/ES persistence, help and guest redirects
   for `/accounts`, `/history`, `/settings` and `/address-book`.
7. Verify action prerequisites separately. Do not submit funding, transfers,
   conversions or payouts without an authorized test fixture. An accepted
   command or preview is not settlement evidence.

| Screen | BFF route | Public API / authority |
| --- | --- | --- |
| Sign-in / MFA | `/api/auth/login`, `/api/auth/mfa` | Embedded identity, `/oauth/token`, verified human Client context |
| Wallet-managed registration | `/api/auth/signup` | Client, user, optional role assignment and federation binding |
| Agreement review | `/api/agreements`, `/api/agreements/accept` | Human-scoped legal requirements, exact document revision, acceptance |
| Operation verification | `/api/auth/step-up` | Embedded TOTP and session token exchange |
| Session | `/api/session` | `/me/profile`, session principal |
| Accounts | `/api/accounts` | `/client-accounts`, own Client scope |
| Balances | `/api/accounts/:id/balances` | Account ownership then exact balance rows |
| History | `/api/accounts/:id/history` | Account ownership then family-specific upstream list/cursor |
| Wallet actions | `/api/wallet/*` | Scoped capability, account ownership, command-bound authorization |
| Logout | `/api/auth/logout` | Upstream revoke, identity revoke and local session destruction |
