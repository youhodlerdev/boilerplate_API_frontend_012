# Runtime configuration

| Variable | Format/default | Secret | Required |
| --- | --- | --- | --- |
| `NODE_ENV` | `development`; `production` on hosting | No | Runtime owner |
| `PORT` | Integer; default 3000 | No | Host supplies in production |
| `APP_ORIGIN` | Exact origin, no trailing slash; falls back to `RENDER_EXTERNAL_URL`, then `http://localhost:5173` | No | HTTPS in production |
| `B2B2X_ENABLED` | Strict `true`/`false`; default `false` | No | Enable after registration and binding readback |
| `B2B2X_BASE_URL` | `https://b2b2x-sandbox.youhodler.com/api` | No | Development also accepts `http://localhost:3700/api` with `APP_ORIGIN=http://localhost:5173` |
| `DATABASE_URL` | Dedicated Postgres connection URI | Yes | Sessions, identity and ready health |
| `SESSION_SECRET` | At least 32 random characters | Yes | Sessions |
| `IDP_KEY_ENCRYPTION_SECRET` | At least 32 random characters, persistent | Yes | Encrypts signing key and TOTP factors |
| `B2B2X_FEDERATION_AUDIENCE` | `enterprises/{ProjectSpodOne UUID}` | No | Live token exchange |
| `IDP_CLIENT_ID` | `projectspodone-wallet` | No | Must match ProjectSpodOne's registered provider |
| `SIGNUP_ENABLED` | Strict `true`/`false`; default `false` | No | Optional Sandbox self-registration |
| `SIGNUP_CLIENT_ID` | Dedicated signup Service Account UUID | No | Only when signup is enabled |
| `SIGNUP_CLIENT_SECRET` | Signup Service Account secret | Yes | Only when signup is enabled |
| `SIGNUP_ROLE_REF` | Optional `roles/{uuid}` | No | Enterprise role assigned to the new Client. Omit for profile and security access only |
| `TEST_DATABASE_URL` | Disposable test Postgres URI | Yes | Explicit database tests only |

Keep real values in ignored `.env` locally and the hosting environment in
production. No secrets belong in `VITE_*`, browser storage, source or integration
documents. Local commands explicitly load `.env`; builds do not need secrets.
Use a dedicated database and issuer for this enterprise. Back up the database
and its encryption secret separately. Do not rotate that secret without a key
re-encryption procedure.
