---
name: deploy-b2b2x-render
description: Prepare, deploy, or troubleshoot a B2B2X client frontend/BFF on Render with Postgres and embedded Sandbox password/TOTP identity. Use for Blueprint configuration, environment cleanup, automatic deployment, live activation and hosting diagnostics.
---

# Deploy a B2B2X client on Render

**Default environment: the frontend, BFF, IdP and database already run on Render; business APIs run on Sandbox. Use that hosted setup for onboarding. Local startup is optional for development/debugging or when the user requests it; it is never a prerequisite for enterprise creation, setup or hosted verification. Do not start duplicate local services, databases or tunnels automatically. Fresh hosting instructions apply only to a separately requested deployment.**

Complete the authorized deployment and verification. Read the existing app/scripts, `integration/`, `integration-status.md`, [runbook](references/render-runbook.md) and [identity procedure](references/embedded-sandbox-identity.md). Current topology: one Node web service serves frontend, BFF and test IdP; Postgres stores sessions, users and encrypted keys. No Kratos, separate minter or ngrok runtime.

## Prepare and reconcile

Use the actual root package scripts and Blueprints. The reusable [Blueprint asset](assets/render.yaml) is a free test starter; adapt names, region, branch and target enterprise. For an existing service, discover current resources/env/commit before changing anything. Do not create a second database/project or replace secrets merely to align a file.

Reuse existing authorization, access and environment inputs. Execute the remaining setup yourself with available APIs/CLI/dashboard, asking only for missing access, a required tool confirmation or a new paid resource decision. For configuration-only requests, finish the concrete changes without deploying. New billable resources need explicit scope; a free plan's current limits must still be checked before creation.

## Deploy and activate

Run offline tests and build first. Keep compile-time code independent of live credentials, database and the public documentation site. `npm run contract:check` is an explicit fresh-contract network check, not part of deployment builds. Use startup migrations on the free web service and wait for readiness.

For a new service, start with business access and signup disabled while obtaining its actual HTTPS origin and publishing discovery/JWKS. Use `provision-b2b2x-enterprise` for compliance-led admission, issuer registration and Enterprise-selected roles. After readback, enable business access and configure the signup Service Account and optional customer role using the [signup guide](../../../docs/deployment.md#optional-self-registration). Customers onboard through `/register`. ProjectSpodOne upgrades its prior application tables in place in its dedicated logical database. Independent wallet projects can use separate logical databases on one Render Postgres instance. Preserve the enabled state, Enterprise audience and stable secrets during routine deployments. [Upgrade guide](../../../docs/deployment.md#database-upgrade)

Keep repository push auto-deploy separate from Blueprint Auto Sync. Confirm the intended branch, trigger and deployed commit. Wait for build, migrations, startup, health and asset results. Retry after a concrete fix or changed condition, not a blind redeploy loop. Platform/backend fixes remain PR-only when the user owns their rollout.

## Show the user where to go

Whenever a Render step needs user interaction or explanation, include a direct link to the **actual resource** plus its menu path from the runbook: Environment for env values, Settings for branch/auto-deploy, Events/Logs for rollout, Blueprint for infrastructure sync, database for Connections/Networking. Explain the exact action and expected result; do not say only “change it in Render”. Derive IDs for a new project, never copy this project's IDs into another deployment.

Verify hosting, then exercise signup, human login, own-account reads, logout, MFA and any requested financial settlement. Cover cross-client denial with automated fixtures and verify it live when an authorized second Client is available. Preserve JWKS and sessions across redeploy and report checks actually run. Update non-secret integration status and clean temporary setup credentials/network access. A healthy login screen with disabled business access is not live integration.
