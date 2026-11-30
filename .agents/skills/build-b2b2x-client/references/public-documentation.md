# Public B2B2X documentation

Use https://business-api-docs.youhodler.com/ as the public starting point. The following was verified on 2026-11-16; recheck the downloaded contract when implementing, because the portal can change without a version-number change.

## Obtain the contract

- Navigation for agents: `/llms.txt`; Markdown pages are linked from that index.
- Bundled schema: `/openapi.json`; the portal also advertises `/openapi.yaml` and `/openapi.md`.
- A browser reader can reject Markdown or truncate the large JSON file. Download those public files with an HTTP client instead of treating that reader limitation as missing documentation.
- Run `npm run contract:check` to fetch the current public schema in memory, validate local `$ref` pointers and the conversion preview adapter, and report source/time/version/SHA-256. Do not commit the full OpenAPI or mirrored documentation. For deeper inspection, download into ignored `.local/contracts/`; treat it as disposable, record provenance, and refresh before each integration change. An explicitly supplied target export can be checked with `npm run contract:check -- --file /path/to/export.json`; never silently replace it. Resolve JSON Pointer escapes (`~1`, `~0`). A network failure is an unverified current contract, not evidence that an old export is current. Version strings alone may not change when content changes.
- The published sandbox base is `https://b2b2x-sandbox.youhodler.com/api`; production is `https://b2b.youhodler.com/api`. Preserve `/api` when appending relative paths. A documented URL does not establish tenant provisioning or connectivity.

## Read the exact operation before implementation

Consult `/integrations/authentication`, `/concepts/identity`, and the specific `/api/reference/auth/oauth-token` operation. The broad authentication guide and the detailed token operation currently differ on some error statuses/envelopes; use the matching OpenAPI operation as the implementation baseline, record the discrepancy, and verify against the target sandbox. Do not combine incompatible examples into an invented protocol.

Human access uses an external IdP and RFC 8693 token exchange at `POST /oauth/token`; the password grant is unsupported. Machine `client_credentials` is not a customer login. Partner exchanges with client credentials and direct registered-IdP sign-in are distinct flows: partner exchanges return an access token only; direct sign-in can also return a refresh token and absolute session lifetime. Public docs establish the protocol, but not the customer's issuer, registered client, callback allowlist, activation, role grants, or user-to-Client mapping. Keep login disabled until the chosen flow is provisioned; do not build a new IdP by default.

For direct sign-in, the public provider lookup is `GET /oauth/federated-sign-in/provider?issuer=...&client_id=...`. For a browser OIDC redirect flow validate the registered provider/response and use state, nonce and PKCE. This wallet instead signs assertions in-process through its selected embedded identity; do not add an unused redirect protocol. Refresh tokens rotate and are single-use. Before refresh/promotion, persist the current token together with a cryptographically random `next_refresh_token` (`yhrt_` plus 43 base64url characters). Serialize refresh across requests and instances; after an ambiguous outcome retry the persisted pair, not a spent token alone. Refused refresh requires sign-in again. `POST /oauth/revoke` ends the refresh session; access tokens still expire normally. Read the full operation for promotion/MFA and recovery semantics before implementing them.

## Customer read slice

- `GET /me/profile` supplies the verified human and workspace, not arbitrary browser IDs. A workspace can be an Enterprise or Client; an Enterprise workspace is not automatically a customer Client. Reject an unsupported mapping instead of granting all downstream access.
- `GET /client-accounts?scope_ref=clients/{uuid}` requires a Client scope. Validate it against the human session and recheck account ownership on reads.
- `GET /client-accounts/{client_account_id}/balances` returns asset rows with exact decimal strings `available`, `held`, and `total`. Do not replace these with a guessed `balance` property or floating-point arithmetic. Money objects elsewhere use `{value, currency}`.
- History uses documented family list routes such as `/deposits`, `/withdrawals`, `/conversions`, and `/internal-transfers`, with `account_ref`, `page_size`, and `page_token` where defined. There is no generic `/operations` list in the verified export. Keep cursors per family, or explicitly design a correct merged cursor; do not imply partial lists are complete history.
- `/capabilities` contains product toggles, not role permission names. Check the endpoint's authorization and session capabilities separately.
- Scope/account IDs, assets, enabled products, known test results, and two provisioned human test users remain environment inputs. Document these gaps without classifying the publicly downloaded API as missing.

Sources: [authentication](https://business-api-docs.youhodler.com/integrations/authentication), [token operation](https://business-api-docs.youhodler.com/api/reference/auth/oauth-token), [identity](https://business-api-docs.youhodler.com/concepts/identity), [client accounts](https://business-api-docs.youhodler.com/reference/clients-and-accounts), [operation model](https://business-api-docs.youhodler.com/concepts/operations).
