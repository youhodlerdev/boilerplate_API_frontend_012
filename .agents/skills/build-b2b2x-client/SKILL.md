---
name: build-b2b2x-client
description: Build or extend a customer-facing B2B2X frontend and backend-for-frontend using public npm dependencies and a supplied API/identity integration pack. Use for a new branded client wallet or connecting its login, balances, history, and financial actions to B2B2X. Does not provision cloud resources.
---

# Build a B2B2X client

**Default environment: the frontend, BFF, IdP and database already run on Render; business APIs run on Sandbox. Use that hosted setup for onboarding. Local startup is optional for development/debugging or when the user requests it; it is never a prerequisite for enterprise creation, setup or hosted verification. Do not start duplicate local services, databases or tunnels automatically. Fresh hosting instructions apply only to a separately requested deployment.**

Build and verify the application. The customer need not have access to `b2b2x-mono`, `ui-andaria`, private registries, or internal SDKs. This wallet demonstrates B2B2X capabilities and serves as a working reference for frontend/BFF architecture, API integration and customer workflows.

## Read the inputs

Read [the integration-pack requirements](references/integration-pack.md), then the user's `integration/` directory and existing app. The public contract is available at https://business-api-docs.youhodler.com/; use [the public documentation guide](references/public-documentation.md) to fetch and validate it on demand before asking the user for an API export. Do not commit full OpenAPI or documentation snapshots; keep source URLs and project-specific integration decisions. Preserve a supplied environment-specific contract and reconcile version differences. Check all OpenAPI references and the selected identity flow before implementing upstream calls. Record missing files, endpoint details, credentials, provisioning, and their owners in `integration-status.md`.

If inputs are missing, continue independent UI/build work with business access disabled and report the precise blocker. Do not invent APIs, replace a login flow with a service token, or return successful fake business data. Building a new identity provider is outside the default scope.

For this repository, the user selected an embedded Sandbox password IdP on Render, replacing Kratos/ngrok. Read `integration/identity.md` and `docs/deployment.md` before changing authentication. The Andaria notes below remain reference material, not a second supported runtime.

If the user identifies an existing customer app or IdP as the reference, inspect its current implementation and tests before asking them to restate its login flow. For an Andaria-style reference, read [the identity adaptation notes](references/andaria-identity.md). Such source access is optional: extract the HTTP contract and provisioning requirements without importing private packages or making that checkout a runtime prerequisite.

## Implement the smallest complete slice

Read [the application requirements](references/application-requirements.md) before implementing a new app or changing its auth/API boundary. For an existing app, preserve the user's stack and adapt these requirements to its scripts and output paths instead of replacing working infrastructure.

For every new customer app, create a distinct visual design. Base its layout, navigation, typography, palette, component styling and assets on the product's purpose, audience and brand. If the brief leaves visual choices open, choose an original direction that fits the product. When starting from a checkout of this repository, replace its reference UI styling, logo, favicon and preview artwork with the new app's design. Reuse account workflows, validation, accessibility behavior and API adapters where they fit.

Use the application shell’s shared content grid for authenticated pages. Keep page titles and primary panels aligned on the same left and right edges at each breakpoint. Reuse the shell’s content width, gutters, and spacing instead of adding independently centered page containers. Limit the width of inner forms when needed and check the new screen alongside an existing screen at desktop and mobile widths.

The default is one root npm package/lockfile, `frontend/` for React/TypeScript/Vite, `backend/` for Node/Express BFF/auth/migrations, and `shared/` only for browser-safe pure validation. Production output is `dist/frontend/` and `dist/backend/`. The BFF serves the compiled UI. For a new wallet based on this repository, reuse `/register` and its existing customer provisioning alongside sign-in, Client Account balances, history, and logout. Customers register after Sandbox federation and the signup Service Account are configured. The Enterprise chooses any customer role assigned during signup. Add a financial action only if requested and its contract, permissions, and sandbox setup are available.

Preserve this repository's `.agents/`, `.claude/`, `AGENTS.md`, and `CLAUDE.md`, plus the integration inputs. Scaffolding into a nonempty directory must not delete them. Use the official frontend generator in a temporary directory if needed, then move generated app files deliberately.

Keep credentials server-side. Resolve allowed financial-account context from the human session, preserve exact amounts, implement authorization/error states, and verify cross-client isolation. Public npm packages and local generated types replace private package imports.

When multiple languages are requested, use complete locale dictionaries for navigation, forms, errors, statuses and accessibility labels. Persist the language preference, update document language and metadata, and format dates and decimal strings for the selected locale without converting financial values to floating point. Verify switching, reload persistence and mobile layouts; never translate API identifiers or currency codes.

## Optional local development

Keep the repository's local launch path working, but do not make the user run it before configuring Render/Sandbox. For code development, follow `README.md` → Local development: root `npm ci --include=dev`, optional private `.env` from `.env.example`, then `npm run dev`. Vite serves the UI and proxies same-origin API calls to the local BFF. Business integration is disabled by default; local UI/build checks need no hosted credentials. If real local integration is explicitly requested, reconcile its own origin, identity trust and database requirements rather than assuming the Render issuer's registration applies to localhost. Do not change the working hosted service to support a local experiment.

## Verify and hand off

Run lockfile installation, typechecking, unit/adapter tests, and a production build without live credentials or a database. Verify hosted health, secure sessions and deep links. Database test suites are separate implementation checks, not a reason to set up a local onboarding environment. With authorized Sandbox access, verify signup into the intended Enterprise, login, owned-account reads and logout. Use automated fixtures for cross-client denial and verify live isolation when an authorized second Client is available. Record unrun checks explicitly.

Deliver the runnable app, actual scripts, env-variable table, route/callback handoff, test outcomes, and `integration-status.md`. A disabled integration screen proves hosting can start; it does not prove live integration works.

For Render deployment, use the bundled `deploy-b2b2x-render` skill when that is part of the user's request. Building the app alone does not authorize creating paid resources.
