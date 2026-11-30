# Environment and public contract

- Backend: `https://b2b2x-sandbox.youhodler.com/api`.
- Console: `https://business-api-admin-sandbox.youhodler.com/`.
- Documentation: https://business-api-docs.youhodler.com/.
- Schema: https://business-api-docs.youhodler.com/openapi.json.
- Checked 2026-11-25: version `0.1.0`, 163 paths, 1,617 resolved references.
- SHA-256: `c2d2880b2f197a07f246ebb1fcf80920d2a98340b5dd2283b2ec8aa53b923da5`.
- Conversion preview, available/eligible crypto networks and fiat funding
  readiness adapters parse the current published response examples.
- The legal requirements, document and acceptance adapters parse all three
  published examples. The export includes the individual wallet-managed
  signup operations and their idempotency headers. It omits the aggregate
  registration and customer KYC status routes. ProjectSpodOne's previous
  live registration evidence is recorded separately in the integration status.

Refresh using `npm run contract:check`. Do not commit full API exports. Source
was adapted from the supplied working checkout, including its reusable skills;
no private npm packages are required.

The current Render origin is `https://b2b2x-client-gen-1.onrender.com`. Login and registration were verified
on 2026-11-24 using the project database and issuer for this origin. See
[`integration-status.md`](../integration-status.md).
