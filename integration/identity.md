# ProjectSpodOne identity

Reuse the reference's embedded Sandbox password/TOTP implementation in this
app's BFF with a dedicated Postgres database and signing key. Passwords use
salted scrypt hashes; identity credentials and upstream tokens remain
server-side. Signing keys and TOTP seeds are encrypted at rest.

The existing Sandbox provider was registered for
`https://projectspodone.onrender.com/idp`; client ID is `projectspodone-wallet`.
The current Render origin requires a provider configured for
`https://b2b2x-client-gen-1.onrender.com/idp` with the authorized subject bindings.
The assertion JWT audience is the registered client ID. The token
exchange audience is separately `enterprises/{ProjectSpodOne UUID}`. Neither
the reference enterprise's audience nor its issuer has been reused.

Public identity routes are `GET /idp/.well-known/openid-configuration` and
`GET /idp/jwks`; they require initialized durable keys. There is no browser
callback or public provisioning/reset endpoint. The operator provisions subjects
through private stdin to `npm run idp:users`, then registers the provider and
explicit Client-scoped Human Actors and issuer/subject bindings. Disable JIT and
email-only linking. Keep hosted enterprise-administrator access separate.

The BFF reserves a local inactive identity and journals each request in Postgres. Its Service Account creates the Client and default account through `POST /clients`, creates the first user through `POST /users`, optionally assigns an Enterprise-selected role at that Client through `POST /role-assignments`, and binds the registered issuer and reserved identity UUID through `POST /users/{id}/federation-binding`. After checking the binding it activates the identity and records completion in one transaction. Subsequent login and wallet operations use the human token.

The existing protocol ACR values remain `urn:b2b2x-client:acr:mfa-if-enrolled`
with AMR `pwd`, and `urn:b2b2x-client:acr:mfa` with AMR `pwd,otp,mfa`. Password-only
assertions never claim two factors. Enrolled users must complete real TOTP before
token exchange. Settings enrollment/disable invalidates identity sessions.

Session cookies use `projectspodone.sid` locally and
`__Host-projectspodone.sid` in production, with HttpOnly, SameSite=Lax, Secure in
production, CSRF checks, rotation and logout. Browser language preferences and
logout broadcasts use a ProjectSpodOne-specific namespace.

## Recover an interrupted registration

- Retry the same email and password. The reservation pins the Enterprise, issuer, Service Account, role choice (including no role) and display name. The BFF serializes retries and reconciles each journaled step. A lost user-create response requires the original idempotency key to identify the same actor. Completed signups preserve passwords, MFA factors and deactivation.
- If an attempted write has an unknown outcome and reconciliation cannot confirm it, signup stays pending. Check the original request, identities, Client external ID, scoped assignment and binding before any operator repair. Keep journal entries and stable keys across restarts.
- When switching from the former aggregate endpoint, finish pending registrations under the old version before cutover where possible. The wallet preserves completed accounts. Unfinished rows with an aggregate request stay inactive for operator reconciliation, including requests archived after a refusal. An untouched reservation can start the wallet workflow under its original Enterprise, issuer and Service Account.

[ProjectSpodOne signup configuration](../docs/deployment.md#optional-self-registration)
