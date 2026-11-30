# Integration inputs

Use the [public documentation](public-documentation.md) and the actual target deployment. Fetch the public contract yourself on demand; do not require private source access or ask the user to supply an already accessible schema. **Do not commit full OpenAPI exports or documentation mirrors.** Keep deterministic tests self-contained with small focused regression fixtures; `contract:check` is an explicit separate network check.

Retain project-specific decisions, not copied platform docs:

| File | Purpose |
| --- | --- |
| `integration/brief.md` | Customer brand or original visual direction, languages, screens and actions in scope |
| `integration/environment.md` | Source URL, selected backend and environment, deployment inputs and how to refresh the contract |
| `integration/identity.md` | One selected identity flow, issuer/subject mapping, audiences, MFA, lifecycle and registration |
| `integration/test-scenarios.md` | Expected Client/account visibility and real scenarios; no credentials |
| `integration-status.md` | Dated verification evidence, current known blockers and deployment revision |

Read existing configuration, sessions and receipts before asking for missing inputs. If enterprise/Clients/roles/identity are not yet provisioned and setup is authorized, use `provision-b2b2x-enterprise` and execute it from the compliance account. If hosting is authorized, use `deploy-b2b2x-render`. Ask only for information or access unavailable through connected tools/records. Do not label a task the agent can complete as a mandatory handoff to the platform team.

Required live facts are the exact Edge HTTPS base including `/api`, chosen Enterprise, issuer/client ID and token flow, and hosting scope/budget. For self-registration, verify the optional customer role reference and the dedicated Service Account permissions listed in the Render signup guide. The signup flow creates the Client, default account, Human Actor, and optional Client-scoped grant. Product agreements, route readiness, verification and Sandbox funding depend on the requested operations. Keep secrets in the existing protected operator context or Render Environment, never in this directory. Record live results separately from UI/build checks with integration disabled. See [Wallet roles](../../provision-b2b2x-enterprise/references/registration.md#wallet-roles).

This repository selected one embedded Sandbox password/TOTP IdP in the Render BFF. No Kratos/ngrok runtime or browser OAuth callback is used. Another app must select and document its actual identity protocol before implementation; building a new IdP is not an implicit default.

An Enterprise is the business customer; a Client is its End Client relationship; a Client Account owns balances; a Human Actor is the login principal. Email alone gives no access. Registration/booking jurisdiction is independent of a route's currency.
