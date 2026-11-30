# Regression fixtures

`conversion-preview.json` is a small example from the public conversion preview
contract checked on 2026-11-16. It locks in the adapter's expected indicative-price
shape and contains no live customer data. It is intentionally stable for offline
tests; it is not the current API specification.

Run `npm run contract:check` to fetch the current published OpenAPI, resolve its
references, and validate its conversion preview example against the same adapter.
Review differences before changing this regression fixture. Full schema exports
are not committed.
