# Andaria as an architectural reference

Inspect the current reference checkout only when the user supplies it. It is optional; no private package or source access is required to build this wallet. Use it to understand responsibility boundaries, not to clone its infrastructure or assume its deployed state.

The useful separation is frontend UI, backend authentication/API integration, and a small shared layer of pure contracts/validation. In this repository these are `frontend/`, `backend/` and `shared/`, with one root package/lockfile and production outputs under `dist/frontend/` and `dist/backend/`.

The browser calls only its own BFF. The BFF owns password verification or the selected identity adapter, signed subject assertions, B2B2X human token exchange/refresh, account authorization and CSRF. An external issuer/subject maps explicitly to a Client-scoped Human Actor; matching email is not authorization. Machine credentials do not replace the human session.

Andaria's historical Kratos/minter implementation is not this project's supported runtime. The selected wallet now uses the embedded Render password/TOTP identity and persistent Postgres. Read `integration/identity.md` and the deploy skill for actual endpoints, settings and verification; do not copy Andaria localhost addresses, secrets, private dependencies or setup commands.
