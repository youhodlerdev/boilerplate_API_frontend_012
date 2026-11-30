# MoliPagos wallet

This customer wallet uses the MoliPagos brand and links to the
[MoliPagos website](https://www.molipagos.com/).

The [Render Sandbox](https://b2b2x-client-gen-1.onrender.com/) supports customer sign-in and registration for the ProjectSpodOne Enterprise.
See `integration-status.md` for evidence and hosting lifecycle details.

An independent customer portal based on the supplied B2B2X reference: React,
TypeScript and Vite in `frontend/`, Express and Postgres sessions in `backend/`,
and browser-safe validation in `shared/`. Node 24.14.0 is pinned.

The wallet supports email/password sign-in, authenticator TOTP, portfolio
allocation and indicative price charts, exact balances, deposit discovery,
transaction history, an address book, agreement review and authenticator confirmation for financial operations. Frond handles shared
wallet data. English is the default and Spanish is available. Business requests
go through the same-origin BFF, which checks Client and account ownership.
Optional Sandbox registration requires the Enterprise setup in the
[deployment handoff](docs/deployment.md).

## Run locally

```sh
npm ci --include=dev
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api`, `/idp` and `/health` to port 3000.
Integration starts disabled. The login screen explains that the connection is
pending; it never supplies demo accounts, credentials or balances. Without a
configured database `/health` returns 503 intentionally.

To preview the local frontend with the hosted MoliPagos Sandbox backend, run
`npm run dev:sandbox` and open `http://localhost:5173`. This mode uses the
hosted customer session and sends wallet actions to Sandbox. For Claude Desktop,
copy `.claude/launch.example.json` to `.claude/launch.json` and select
`client-sandbox`.

## Build and check

```sh
npm run build
npm test
npm run contract:check
npm run test:e2e
npm run test:e2e:dev
npm run skills:check
```

The production build contains `dist/frontend/`, `dist/backend/` and
`dist/shared/`. `test:e2e` needs an installed Playwright Chromium. A disposable
Postgres can be supplied as `TEST_DATABASE_URL` for `npm run test:db`; never use
the live database for this suite. Contract checking downloads the public schema
in memory, independently of the deterministic tests.

With a dedicated database and runtime configuration:

```sh
npm run db:migrate
APP_ORIGIN=http://localhost:3000 npm start
```

Production requires HTTPS and `NODE_ENV=production`. The BFF serves both the UI
and `/api`. See [configuration](docs/configuration.md),
[integration status](integration-status.md) and [deployment handoff](docs/deployment.md).

The original project's credentials, runtime state, account IDs and deployment
identity were not copied. Canonical reusable skills are retained in `.agents/`;
the `.claude/` links point at them.
