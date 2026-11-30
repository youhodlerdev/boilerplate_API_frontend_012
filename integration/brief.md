# MoliPagos wallet brief

Build the MoliPagos customer wallet alongside
[molipagos.com](https://www.molipagos.com/), based on the existing B2B2X wallet.
Use the website's navy and teal palette, Inter body text and Space Grotesk
headings. Link to the website from the wallet.

Use the existing React/TypeScript/Vite and Express BFF architecture, embedded
Sandbox password/TOTP identity, durable Postgres sessions, exact balances and
independent history cursors. English default and Spanish are retained from the
reference. The existing ProjectSpodOne Sandbox enterprise is the development
target. Its client ID, cookie namespace, preference key and session channel
are stable runtime identifiers. A MoliPagos enterprise, credentials and wallet
domain would require separate configuration.

On 2026-11-17 the user approved Sandbox registration in CH, administrator
`sergey+projectspodone+sandbox@youhodler.com`, the reference's services and fees
(platform 10 bps, enterprise 0 bps). Use supported Sandbox setup and do not
inherit another enterprise's credentials or federation trust.

The reference's wallet action UI is included. No test funding, real transfer,
conversion or payout was requested. Availability must come from actual
capabilities, account balances, recipients and route readiness.
