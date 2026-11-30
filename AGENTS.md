# MoliPagos wallet

This repository contains a React/Vite frontend, Node/Express BFF with embedded Sandbox password/TOTP identity, and reusable setup skills. Inspect existing configuration and verified status before changing the runtime.

- Use `build-b2b2x-client` for building or integrating a customer app; use `deploy-b2b2x-render` for Render preparation and deployment.
- Use `b2b2x-frond-data` and the official Frond skills for shared wallet data. Use the supplementary `frond-app-composition`, `frond-form-workflows`, `frond-node-mechanics`, `frond-resource-models`, `frond-runtime-diagnostics`, and `frond-runtime-testing` skills for application-level guidance. Follow the wallet conventions and the installed Frond 0.7 APIs. For supplementary guidance labeled Frond 0.5 or 0.6, use the 0.6 rule unless the installed package’s `MIGRATION-0.7.md` supersedes it.
- Use `contract-design`, `contract-first-delivery`, and `failure-classification` for frontend/BFF contract changes, and `public-http-boundaries` for server request handling. Preserve the delivered B2B2X API contract and existing wallet behavior unless the task calls for a change.
- Use `application-navigation`, `application-localization`, `application-observability`, and `browser-acceptance-testing` when changing those areas. The supplementary application and contract skills came from `ui-vault` at `f639231` through `b2b2x-client`.
- Use `provision-b2b2x-enterprise` for compliance-led enterprise admission, remote test setup, customers, roles, verification, accounts, routes, recipients and resumable funding.
- Keep browser code/assets in `frontend/`, server/auth/migrations in `backend/`, and only pure browser-safe validation in `shared/`. One root package/lockfile drives both builds.
- Fetch current public API documentation on demand; do not commit full OpenAPI exports. `integration/` holds project decisions and target-specific inputs, not a documentation mirror.
- Canonical skills live in `.agents/skills/`. Claude Code paths link to those directories, and `CLAUDE.md` links to this file. Edit the canonical source once.
- `skills-lock.json` pins the source, revision and content hash of every vendored skill (the official Frond set and the ui-vault imports). `npm run skills:check` fails on a local edit; after copying a skill from upstream, set its revision and run `npm run skills:lock`. `npm run hooks:install` enables the pre-push hook in `.githooks/`, which runs typecheck, unit tests and this check.
- Preserve skill directories, instruction links, and user integration inputs when scaffolding. For an existing app, respect its stack and conventions.
- Use public packages and the delivered public API/identity contract. No private platform source or package access is a prerequisite.
- Keep secrets outside prompts, source, logs, and browser bundles. Missing live inputs are blockers to live verification, not permission to invent success data.
- Distinguish preparation from external deployment, and verified hosting from verified live integration. Follow the user's authorized scope.
- Keep repository documentation and generated instructions in English.
