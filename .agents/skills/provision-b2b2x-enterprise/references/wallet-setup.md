# Wallet setup and verification

## Provision only missing resources

Start from the actual enterprise receipt and public contract. List all pages, including archived/disabled records where supported, and map logical names to IDs in the environment ledger. Do not assume default accounts, assets, routes, grants or agreements from another environment exist here.

Use [wallet self-registration](registration.md#customer-self-registration) for new customers. It creates a Client with its default account and assigns **Customer** to the Human Actor on its own Client subtree. Create extra accounts such as Reserve only for requested scenarios. Verify cross-client denial with automated fixtures and exercise it live when an authorized second Client is available.

Inspect available capabilities for balances/accounts/history, own Client reads, internal transfers, conversions, withdrawals, funding endpoints and recipients. A valid account-read grant alone may not satisfy transfers: the verified downstream flow also required own `clients.read`. Do not solve a missing capability by granting platform-wide access.

## Agreements and rails

Read active platform and enterprise service bindings, fees, settlement/operator selection, supported assets/networks, fiat rails, and route readiness. Record unavailable combinations; adding a wallet row does not enable a rail. Agreement dates must cover the operation accounting date: some downstream lookups use midnight UTC. Do not backdate live agreements merely because a sandbox bootstrap does so.

Crypto readiness needs compatible custody bindings; bank readiness needs available provider routes and account details. On this contract, fiat funding/destination read scope is the **route-owning platform operator**, with `account_ref` selecting the authorized customer account. Crypto uses the Client scope. Authorize ownership in the BFF before looking up provider-scoped fiat data. Do not guess the operator from the Client or Enterprise ID.

Use provider-created test funding coordinates. Never make up usable IBANs, bank routes, deposit addresses or successful balances. Terms-gated rails need their real acceptance flow. A route shown unavailable stays unavailable until the responsible configuration is supplied.

## Address book and actions

Create clearly labeled test crypto and bank recipients from actual test endpoints; persist recipient IDs and the account/network/asset relationship. Recipient scope differs by rail: do not assume a crypto Client-wide entry and a bank account-specific entry have the same model.

The API refuses PATCH on active withdrawal destinations with `409 state_conflict`, reason `withdrawal_destination_not_disabled`. Disable, edit and re-enable explicitly; do not silently toggle state when saving. Preserve a pending command's recipient snapshot and refuse confirmation if its coordinates changed.

Preview before confirmation. Preserve exact decimal strings and returned fees, quote validity, network, rail, beneficiary and source/target. Bind action authorization to the immutable command. Respect real MFA/step-up and compliance decisions; never fabricate reviewer assurance. Persist idempotency keys before POST and reconcile the operation to its terminal state. HTTP acceptance is not settlement.

## Test funding

Read any bootstrap opening balances first. Use the deployment's supported sandbox deposit simulator or authorized internal transfers from available test liquidity. Do not patch ledgers, invent balances, start a new provider or alter shared route policy as an automatic fallback.

The example fixture targets were EUR, USD, USDC, USDT, BTC and ETH; amounts belong to the requested fixture plan, not a universal skill default. Re-running provisioning reconciles previous funding operations and **does not replenish** spent test balances. New top-ups require a distinct requested fixture operation.

### Additional accounts without a service API key

Account creation is not inherently a service-account operation. When authorized, assign a normal Client-scoped `wallet_account_manager` role (`accounts.read`, `accounts.create`) to the existing wallet Human Actor. Keep the ordinary financial role separate. Check fresh `/me/capabilities`, the human subject and Client context, then call `POST /client-accounts` with `{scope_ref:"clients/{client_id}",display_name:"Reserve"}` and a persisted UUID `Idempotency-Key` through that human session. Read all account pages first and read back the returned active account in the same Client. Do not create a temporary API key merely because the console lacks an account-creation button. Do not grant `client_admin` for this limited operation.

### Verified CHF funding and operation checks

On 2026-11-16 the verified Primary Client could create a CHF/SWIFT funding endpoint with `POST /funding-endpoints`, `{account_ref:"client-accounts/{id}",rail_class:"fiat",routing:{asset:"CHF",fiat_rail:"swift"}}`. The endpoint became active and the console's **Fiat Funding → Simulate a Deposit** submitted one incoming transfer through the normal deposit pipeline. A 1,000 CHF test deposit settled with a 1 CHF platform fee and credited 999 CHF. These are observed fixture values, not prescribed future top-ups.

The conversion catalog is paginated: the observed catalog had 111 pairs and CHF→USDC was beyond its first 100 rows. Follow `next_page_token` before declaring a currency unsupported. A 50 CHF conversion settled with a 0.05 CHF fee. Its final USDC amount differed from the nonbinding preview; reconcile against the terminal operation's `target_amount`, not the indicative estimate.

For each confirmation, persist the wallet intent and operation ID, then read the operation until terminal or a concrete review gate. Replaying the same confirmed intent must return the same operation ID and leave balances unchanged; it can return the original cached status, so refresh the operation separately. Verify both accounts' histories and cross-client denial after creating an additional account.

### Internal-transfer compliance review

In the observed CH Sandbox deployment, an internal transfer remained `pending_compliance` even with verified parties, sufficient funds, allowed policy and enabled service. The compliance implementation deliberately keeps a family without a screening subject in manual review, including internal transfers, even when the rule engine returns allow. A source regression test explicitly covers this behavior. Customer or enterprise-admin verification permissions do not grant the operator's transaction-review queue.

Inspect the exact assessment through the authorized compliance-operator workflow. Preserve the pending operation and request that operator session when unavailable. Do not broaden the customer's role, disable screening, patch a ledger, fabricate a reviewer assertion, cancel/recreate the transfer, or label the pending state a settled transfer. Missing rule inputs and shadow-rule diagnostics are not by themselves the cause of a denial; distinguish them from the recorded review gate. After an authorized review, reconcile the same operation ID and source/target balances.

The verified operator UI path is **Compliance → Transaction reviews → Pending → Enterprise → assessment**. Match the operation ID, amount, source and target before choosing **Allow assessment**; the confirmation records the reviewer and an optional private note. For an authorized synthetic fixture, describe its test purpose honestly. Verify **Allowed** and the recorded decision, then read the same operation through the customer BFF. A decision is not itself settlement evidence.

The observed 100 CHF own-account transfer settled after review: source debited 100 CHF, target credited 99.9 CHF, and the 0.1 CHF fee was deducted from the transferred amount. Do not assume the fee is charged on top. The source history included the settled operation while the deployed target history remained empty. Incoming-history support is tracked in platform PR #854; do not resubmit a settled transfer to repair history. When a target-account list returns the source as `account_ref`, the BFF may accept it only for `internal_transfer` with matching `family_params.source_ref` and the authorized account as `family_params.target_ref`. Preserve the account ownership check and pagination; reject unrelated rows.

## Evidence for completion

Record IDs and observed outcomes separately for registration, bootstrap, user activation, customer accounts, roles, funding, routes, endpoints, recipients and app integration. Verify human login and logout, exact balances, transaction history, own-account transfer, conversion preview/confirmation when authorized, deposit instructions, recipient lifecycle, cross-client denial and operation refresh. State which external payout paths were only previewed. Verify hosting separately from customer integration.

For UI forms, enforce server validation plus localized inline errors on blur/submission, focus the first invalid field and prevent invalid requests. Preserve passwords exactly at login; do not add registration-style complexity requirements to existing credentials. Validate amount positivity/precision/available limits without floating point, IBAN checksum, BIC shape, country codes and required routing pairs according to the actual contract. Syntax checks do not establish bank account existence or crypto address ownership.


## Administrator and simulator workflow

Recheck the signed-in account and enterprise after opening any first-access link; another tab may have changed the shared console session. A stale URL scope is not authority. Use the compliance session for enterprise admission/transaction reviews and the enterprise administrator for its Clients and setup. Customer password login uses the wallet, not hosted console invitations.

For requested simulation, verify effective `sandbox_simulator.run` and the read permissions for the target resources. Confirm that **Simulate review** is visible and callable. See [Wallet roles](registration.md#wallet-roles).

Start the enterprise verification case through its supported form. For each Client use **Generate verification link**, select the intended test country/type, wait for **Verification link ready**, then **Simulate review** with the requested outcome. The observed deployment supported Company KYB but not Individual KYC; recheck current support. Keep links private and use the simulator's test-data behavior instead of fabricated personal documents in real provider forms.

Simulate once per ready subject and reconcile asynchronous progress. Require terminal `kyc.sandbox.review_job.completed` and **Verified / Verification complete** for each Enterprise or Client being verified. Record failed/pending subjects separately and resume existing cases.

`simulation_target_not_ready` can mean an unstarted applicant or an in-flight simulation. Inspect case/job status before retrying. `flow_unresolved` can hide `target_behind_current`; refresh authoritative status and resume the current stage, not Company after Signatories/Form K. Terminal approval must not reopen verification.

An earlier optional-beneficiary simulator defect blocked empty categories marked `canSkip=true`. Required categories and unresolved linked-person reviews must still block approval. That defect and an independent admin stage-resume defect were resolved in the observed setup; they are historical diagnostic examples, not reasons to repeat a rollout. See [simulator rollout](sandbox-rollout.md) only for a newly confirmed defect. Verification success does not establish route/provider readiness.

For authorized diagnostics, resolve the actual Sandbox cluster and network from current configuration. Valid AWS SSO alone does not prove VPN/Kubernetes reachability or the correct account. Keep task-local configs, sanitize logs, and preserve default contexts. Do not change allowlists, reviewer assurance, provider data or verification stamps to force completion.

## Manual password administration

Use [manual customer setup](registration.md#manual-customer-setup-for-requested-fixtures-or-migrations) for an explicitly authorized migration or password administration. Reconcile existing subjects before running `npm run idp:users`. An upsert resets the password and invalidates sessions. Preserve hosted administrator credentials and unrelated actors.
