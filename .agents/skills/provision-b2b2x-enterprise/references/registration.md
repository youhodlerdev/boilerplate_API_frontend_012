# Compliance-led registration and customer identity

## Entry point and principals

For this project, begin with a **compliance/operator account**, at [Sandbox Compliance sign-in](https://business-api-admin-sandbox.youhodler.com/compliance), select the actual **Platform operator** scope, then **Enterprises → New enterprise**. Reconfirm the active account and environment banner. The published Sandbox Edge base is `https://b2b2x-sandbox.youhodler.com/api`; verify the console's selected backend. A Vercel frontend hostname or a checkout's `.env.development` is not evidence of its live backend.

An enterprise administrator configures its own enterprise and Clients after first access. A customer Human Actor uses only its Client. Neither replaces the compliance principal for admitting/provisioning enterprises. Scope text left in a URL after switching accounts does not grant access.

Before creation, reconcile the registry across **all pages**; console search may filter only the current page. Preserve a partial enterprise and resume **Continue setup**. Do not create a replacement merely because first access, booking or verification failed.

## Admission, booking and provisioning

Recheck the current public operation schema before writes. Paths below are relative to the Edge `/api` base:

| Operation | Required context / result |
| --- | --- |
| `POST /enterprises` | Platform-operator binding with `enterprises.create` on an enterprise wildcard anchored at that operator. Admits the enterprise and default master account. |
| `POST /enterprises/{id}/provision` | Platform-operator binding with `enterprises.provision` on the enterprise wildcard. Resumable service, access and agreement setup. |
| `GET /enterprises/{id}/first-access` | Read the recorded first-access state through the authorized operator context. |
| `POST /enterprises/{id}/first-access/resend` | Use only for an actual failed/missing/expired access delivery after reconciliation. |

Admission body: `legal_name`, uppercase ISO-2 `jurisdiction`, `designated_admin:{email,display_name?}`, optional `external_id` and `metadata`. Use the user's approved test details; admission alone does not create all administrator permissions, service agreements or verification.

Console setup continues through **Registration and booking → Services & fees → Review & provision → First access**. Read the actual booking entity after country confirmation. If absent, use the supported **Change booking entity** action with an available legitimate operator. Do not infer Switzerland/Argentina from CHF/ARS routes or invent an operator ID. If the candidate list fails, diagnose that dependency and retain the admitted record.

Provision body: `designated_admin`, `service_types`, `platform_fee_bps`, optional `enterprise_fee_bps`, `effective_from`, and supported first-access fields. Read deployed `provisioning.first_access_options` before selecting. The public enum supports `magic_link`, `passkey_enrolment`, `enterprise_idp`; **Hosted identity provider** is a UI label, not a literal `first_access_method:"hosted"`. Omit a method when the selected hosted flow delegates the choice to the deployment. Pin it after the first attempt.

The existing test profile selected custody, conversion, crypto/fiat deposit, crypto/fiat withdrawal and internal transfer, with platform **10 bps = 0.1%**, enterprise **0 bps**. These are approved fixture choices, not universal defaults. Do not enable staking or change fees implicitly. Agreement effective dates must cover operation accounting dates; do not arbitrarily backdate.

Save the receipt: enterprise, booking operator, administrator actor, provider, roles, completed/reused steps, first-access method and delivery result. Read back agreements and first-access state. A sent receipt is not mailbox delivery or successful login. Use an existing valid administrator session or ask the mailbox owner to open the latest link if necessary. Avoid repeated resends that invalidate older links. Never expose magic links in logs or screenshots.

Historical development signup could leave an admitted record after a failed link/bootstrap. Inspect that existing record and normal sign-in before any replacement. Landing signup is not the supported creation workflow for this project. Do not reset consumed tokens or forge verification to recover it.

## Wallet roles

Leave `SIGNUP_ROLE_REF` unset for registration only. If configured, use an active role scoped to the Enterprise. The customer receives this role at the new Client with explicit subtree scope. Verify the separate signup Service Account grant using the [required permissions](../../../../docs/deployment.md#optional-self-registration). For requested Sandbox simulations, grant the operator `sandbox_simulator.run` at the target Enterprise with explicit subtree scope, plus the permissions to read the affected resources.

## Register the customer issuer

1. Deploy discovery/JWKS with business access disabled for a new service. Use the actual stable HTTPS issuer `{wallet-origin}/idp` and durable signing keys. See the [embedded identity procedure](../../deploy-b2b2x-render/references/embedded-sandbox-identity.md).
2. `POST /identity-providers` (`identity_providers.manage`): `scope_ref=enterprises/{id}`, `protocol:"oidc"`, `issuer_uri`, `jwks_uri`, `client_id`, `claim_mapping`, `auto_jit_provision:false`, `link_by_verified_email:false`. Read back scope, status, issuer and client ID. JWT audience is the provider `client_id` / `IDP_CLIENT_ID`. The separate token-exchange audience is `enterprises/{id}`.
3. Map `external_subject` from `sub` and email from `email`. Map `urn:b2b2x-client:acr:mfa-if-enrolled` with required AMR `["pwd"]` to normalized `mfa-if-enrolled`. Map `urn:b2b2x-client:acr:mfa` with `["pwd","otp","mfa"]` to `mfa`. Require a real code for enrolled users and preserve Sandbox assurance policy.

Prefer an existing authorized human principal for issuer setup and any requested manual migration. If a temporary setup service credential is needed, grant only the permissions required for that operation at the owning Enterprise. Reconcile it before issuing credentials and revoke it after readback. Keep this credential separate from the ongoing signup Service Account.

## Customer self-registration

Follow [Render signup activation](../../../../docs/deployment.md#optional-self-registration). The wallet backend uses the existing issuer and its dedicated Service Account to create the Client, create the user, grant a role when configured and bind the subject. Record credential expiry and rotation.

Verify the default account, scoped grant, ordinary login, logout and same-details retry. Preserve the registration journal across interruptions. Verification and funding follow their separate Sandbox workflows. [Signup recovery](../../../../integration/identity.md#recover-an-interrupted-registration)

## Additional users of an existing Client and identity migrations

Use the ordinary invitation or authorized administrative flow for an existing Client. Verify the existing Client and its default account before adding a user. New Clients and their first users enter through customer self-registration.

1. Reconcile email and subject before using `npm run idp:users` through authorized hosted administrative access with private JSON stdin. An upsert on an existing subject resets its password and revokes sessions. Keep this tool away from self-registration retries and their journals.
2. `POST /users` (`users.create`) with `scope_ref=clients/{id}`, email and display name. The console's **Users → Create User** sends a hosted invitation, which follows a different login flow.
3. `POST /role-assignments` (`role_assignments.create`) with `principal_ref=users/{actor_id}`, `role_ref=roles/{role_id}`, Client `scope_ref`, `scope_anchor_kind:"explicit"` and `scope_propagation:"subtree"`.
4. `POST /users/{actor_id}/federation-binding` (`users.manage`) with `{issuer_uri,external_subject}`. Use the identity-store UUID for the subject. Read `GET /users/{actor_id}` and verify `federation.issuer`, `federation.external_subject` and grants.

If a hosted or old-issuer actor rejects rebinding with `human_actor_federation_conflict`, preserve it. For an authorized migration, create and bind a new explicitly named actor under the same Client and role. Preserve historical accounts and funds.

## Distinct enterprise-owned first-access protocol

An Enterprise with `first_access_method=enterprise_idp` uses invitation and `activate-federated` with the Service Account linked to its registered IdP. Direct user creation and direct federation binding are disabled in that flow. The embedded wallet uses hosted administrator first access followed by registration of its separate customer issuer.
