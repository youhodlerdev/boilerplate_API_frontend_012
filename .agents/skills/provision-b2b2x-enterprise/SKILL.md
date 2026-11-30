---
name: provision-b2b2x-enterprise
description: Create and configure a test B2B2X enterprise from a compliance/operator account, including administrator access, customer identities and roles, verification, accounts, routes, recipients and resumable sandbox funding. Use for new enterprise onboarding or completing an existing test setup.
---

# Provision a B2B2X enterprise

**Default environment: the frontend, BFF, IdP and database already run on Render; business APIs run on Sandbox. Use that hosted setup for onboarding. Local startup is optional for development/debugging or when the user requests it; it is never a prerequisite for enterprise creation, setup or hosted verification. Do not start duplicate local services, databases or tunnels automatically. Fresh hosting instructions apply only to a separately requested deployment.**

Complete the authorized setup, not just instructions for the user. Read [registration and identity](references/registration.md), then [wallet fixtures](references/wallet-setup.md). Use `build-b2b2x-client` for app changes and `deploy-b2b2x-render` for authorized hosting. Public documentation and supported consoles/APIs are sufficient; private platform source is optional diagnostic evidence.

## Establish the target and access

**Start at [Sandbox Compliance](https://business-api-admin-sandbox.youhodler.com/compliance), sign in with the compliance account, then create enterprises in the platform-operator scope.** An existing enterprise administrator or customer cannot create peer enterprises. Verify the signed-in principal and effective grants, not just a role label or scope in the URL. Use the selected Sandbox console and backend; do not fall back to landing signup, development, or production because the operator session is missing.

Read the existing integration documents, private resumable ledger, available sessions and non-secret deployment configuration before asking questions. Resolve the actual backend, enterprise name, administrator email, registration country, booking operator, services, fees, requested fixtures, hosting scope and budget. Reuse explicit choices and approvals already in the conversation. Ask only for genuinely missing access/inputs or a confirmation specifically required by the tool; batch concrete changes into one review when possible. Do not impose repeated micro-approvals or hand off work the agent can perform. Missing access is a blocker to that phase, not to independent preparation.

If a live test needs an approved Sandbox email alias, append a purpose to the administrator's existing local-part, for example `owner+enterprise+signup-check@example.com`. Preserve the enterprise tag. Never copy credentials or IDs from another environment. Registration country, legal booking entity and supported currency are separate facts.

Use an ignored mode-0600 ledger per backend and enterprise. Record logical names, IDs, phase, request hashes, stable idempotency keys, operation IDs and last verified status. Keep credentials separately protected. Read all list pages and reconcile before writing; a timeout means unknown outcome, not permission for a fresh mutation. Resume partially completed provisioning instead of creating replacements.

## Complete in dependency order

1. Under the compliance/operator session, find or admit the enterprise, confirm registration and booking, provision the requested services/fees and hosted administrator first access. Verify the durable receipt.
2. Establish the Enterprise administrator session. Confirm the intended [wallet roles](references/registration.md#wallet-roles) and any required Enterprise verification.
3. Register the deployed wallet’s password/TOTP issuer. Configure the dedicated Service Account and optional Client-scoped role using the [registration guide](../../../docs/deployment.md#optional-self-registration). ProjectSpodOne upgrades its prior application tables in place in its dedicated logical database. Hosted administrator first access remains separate. [Upgrade guide](../../../docs/deployment.md#database-upgrade)
4. Use the wallet's `/register` flow for customer onboarding. It creates the Client, default account, Human Actor, configured wallet grant and explicit issuer/subject binding. Verify the resulting resources and customer session. Additional fixtures or manual customer provisioning apply only to a specific authorized scenario.
5. For requested operations, verify registered Clients as needed and reconcile agreements, account-specific route readiness, funding endpoints and recipients. Check the operator’s effective simulator permission for authorized simulations. Follow [Sandbox Client funding](../b2b2x-sandbox-fund-client/SKILL.md) for requested simulated deposits and [route diagnostics](references/route-diagnostics.md) for unavailable routes.
6. Verify signup, human login, own accounts/balances/history and refresh/logout. Verify live cross-client denial when an authorized second Client is available and track requested operations through terminal settlement or the exact pending review gate.
7. Update non-secret integration status with evidence and unresolved gates; remove temporary credentials/files and restore temporary network access. Do not leave an agent-owned MFA factor on a user's account.

For a new enterprise, choose whether a new wallet deployment is requested. The existing wallet's federation audience selects one enterprise: do not silently retarget it or reuse another enterprise's trust. Keep hosting bootstrap and existing-service updates separate.

## Boundaries and completion

For platform or tenant-infrastructure defects, [prepare a validated PR](references/sandbox-rollout.md); this project's user owns merging and rollout. Do not change running images, shared provider policy or ledger data. Client-repository commits/pushes and configured Render auto-deploy follow the user's separately authorized scope.

Record preparation, hosting, access issuance, verified login, verification, route readiness and settlement separately. Capture reusable findings here; actual IDs and observations belong in the environment ledger/integration status. Never put passwords, API keys, tokens, verification links or private signing material in skills. Do not claim a skipped check passed.
