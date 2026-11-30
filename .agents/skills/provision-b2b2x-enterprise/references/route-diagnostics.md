# Diagnose unavailable Sandbox routes

Historical cases below are diagnostic examples from 2026-11-16/17, not current blockers or instructions to reapply old repairs. Re-read present route/status/deployment evidence before acting.


Use after the intended enterprise and Client identities exist, especially when KYB succeeds but deposit forms remain empty. Verification, route discovery and endpoint provisioning are separate gates. Record evidence for each; do not repeat verification to repair routing.

## Read the decision at the correct layer

- `GET /available-crypto-networks?account_ref=client-accounts/{id}&direction=deposit` returns only currently usable combinations. An empty list does not identify the reason.
- `GET /eligible-crypto-networks?scope_ref=clients/{id}&direction=deposit` describes topology/commercial eligibility, not account-level runtime readiness. Do not substitute it for the provisioning picker.
- `GET /funding-routes/readiness?account_ref=client-accounts/{id}` returns fiat routes including unavailable routes and reason codes. In the observed implementation this endpoint does not diagnose crypto.
- With authorized infrastructure access, correlate `rail_availability.runtime.denied` by the exact `target.account_ref`, asset, rail and direction. Inspect technical, commercial, runtime and feature-flag statuses separately. Keep raw logs private and print only these fields and reason codes.

| Evidence | Meaning and next check |
| --- | --- |
| Technical available, commercial eligible, flags enabled, runtime `crypto_route_unavailable` | Inspect custody target resolution for the commercial route-owning operator. Adding customer permissions or repeating KYB does not create a custody route. |
| `crypto_provider_projection_missing`, `crypto_provider_disabled`, `crypto_provider_adapter_unavailable` | Inspect the selected provider's local projection/status/adapter registration. These are distinct from a missing custody route. |
| `fiat_party_not_supported` | The selected adapter rejects the account-holder type/profile. Inspect the actual route binding and provider contract; do not remove the check just to enable the UI. |
| No candidate at all | Check active asset/rail support as well as runtime configuration. An existing provider route alone does not ensure the public catalog will list it. |

Discovery is not final admission. Once a route becomes available, endpoint provisioning still checks account ownership, lifecycle/verification admission and actual provider readiness. An accepted asynchronous request is not an active endpoint or a settled deposit.

## Operator-scoped custody: existing vault with no owner

Observed on 2026-11-16: the existing Sandbox Fireblocks and mock `platform-omnibus` rows were active but had `platform_operator_ref = NULL`. The deployed resolver selects an active omnibus by **provider and platform operator**, so both produced `custody.default_binding.vault_missing`; rails-router excluded all 22 observed crypto deposit combinations. Supported assets, commercial services and feature flags were already enabled.

The schema migration added a nullable operator reference and a unique active-omnibus index. It did not assign ownership to historical rows. The packaged Sandbox provider configuration named the Demo Operator, but the current infrastructure overlay only ran schema migrations, not that seed. A successful migration Job therefore did not establish complete routing configuration.

Confirm the exact state through supported read APIs or an explicitly authorized read-only diagnostic transaction. Compare the existing provider/vault IDs, active status, ownership and the deployment's intended operator. Do not fall back to another operator's vault. Never infer ownership from a vault label alone.

A repair must be environment-owned and reviewable. In this project the user merges and deploys fixes: create the PR, validate it locally, and leave rollout to the user. A narrow repair can bind only the known existing NULL-owned omnibus rows, preserve provider capabilities and external vault mappings, reject missing/disabled/unexpected records or a different owner, and let the unique index reject a competing active omnibus. Test all-or-nothing rollback and idempotence. Do not reapply a broad seed that could overwrite unrelated back-office changes merely to fill this one column.

The observed repair is in `k8s-tenant-b2b2x`, under `apps/custody-routing-service/envs/sandbox/pre-deploy/`. It is a one-off transactional Job, with no automatic retries and no TTL that would recreate it repeatedly. It changes neither application images nor other environments. After the user applies it, verify Job completion, both ownership values, and discovery for the existing accounts. Remove the one-off manifest after successful reconciliation. Reverting the manifest does not undo committed data; clearing ownership after endpoints or transfers use it is not an automatic rollback.

## Fiat: Conduit does not accept Client parties

Observed Sandbox default bindings for the Demo Operator select Conduit for EUR/SEPA and USD/Fedwire/SWIFT, with active provider tenants and virtual-account modes. The deployed Conduit readiness checker and receive-endpoint provisioning both reject a `clients/...` party before onboarding; they require `enterprises/...`. The observed verified Primary Client consequently returns `fiat_party_not_supported` for all three routes. Creating a company-type Client or completing its KYB does not turn it into an Enterprise resource.

This is a provider-integration boundary, not a missing wallet role or evidence of failed verification. Do not relabel a Client as the parent Enterprise, weaken the party guard, replace account ownership, or route customer money through an enterprise account to bypass it. Client EUR/USD support needs a provider/route that explicitly supports that holder model, or a separately designed and tested extension to the adapter. Enabling a sandbox mock route is a distinct environment configuration decision, not proof that Conduit supports it.

The observed ARS option comes from Bind; it does not imply Argentina enterprise registration or booking. Do not create ARS coordinates as a substitute for requested EUR/USD. Reconcile registered country and legal booking entity from their own records. A listed route can still fail later provider-specific party validation.

## Diagnostic hygiene

Read only the intended Sandbox namespace and subjects. Keep service credentials inside the existing service process; do not print environment variables, connection URLs, provider payloads or browser sessions. For optional SQL diagnostics use an explicit `BEGIN READ ONLY` transaction and selected configuration columns, not customer dossiers or financial history. The observed PostgreSQL pooler rejected a driver startup `statement_timeout` option with `08P01`; SQL-level transaction settings avoid that startup incompatibility. This is not a reason to alter pooler configuration.

Store deployment images, sanitized reasons, proposed PR and pending readback separately from completed setup in the resumable ledger. No endpoint, balance or successful remote operation should be claimed before actual post-deployment verification.
