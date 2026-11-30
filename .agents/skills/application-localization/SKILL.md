---
name: application-localization
description: Authors typed translation keys, interpolation, locale catalogs, language selectors, and live translated model values. Applies to displayed text, accessibility labels, validation messages, notifications, locale changes, and translation review; preserves the existing money-formatting policy.
metadata:
  ui-vault-group: frontend
---

# Application localization

## Message contract

Locate the source-language catalog, supported locales, typed consumers,
interpolation contract, fallback policy, and review provenance before changing
a displayed meaning. Use the established source language; English is the default
only when none is established, and user instructions override that default.
Key-based catalog and typing rules below apply where the project uses those
contracts; they do not require replacing another localization system.

- Preserve approved meaning. A key, API field, design layer name, or old
  translation alone does not establish meaning; surface conflicts for review.
- Give one displayed meaning one stable namespaced key. Rename an existing key
  with its producers, consumers, catalogs, and tests in the same migration. For
  generated catalogs, follow the catalog workflow below and wait for regenerated
  catalogs before migrating consumers.
- Translate complete sentences and workflow labels together, because grammar
  and word order vary by locale. Avoid assembling sentences from fragments.
- Keep interpolation parameters typed at the catalog boundary. Pass every
  required parameter and no extra parameters; preserve placeholder names,
  parameter types, plural selectors, and intentional markup across locales.
- Keep protocol values, test IDs, telemetry, and developer diagnostics outside
  the catalog. Translate their user-facing explanation at the display boundary.

## Display boundary

Use the consuming project's message representation and translation boundary.
Local failures, notifications, and workflow metadata do not inherently require
message descriptors.

When a message is retained for later display and must use the locale selected
at display time, preserve enough information to translate it then through the
project's existing deferred-translation mechanism.

For translation at a runtime state owner and the distinction between live
and deferred messages, read [references/i18n.md](references/i18n.md#runtime-owned-display-text).

Treat remote message descriptors as untrusted transport input. Preserve their
key-and-parameters shape, then resolve them through one application-owned
validation and fallback policy. A remote key does not become a trusted catalog
key through a cast. Keep unknown-key and invalid-parameter fallbacks in that
resolver rather than duplicating them in notification views.

Preserve protected names, identifiers, URLs, addresses, units, and intentional
markup according to the established language policy.

## Live locale

Use the project's existing locale integration and supported update mechanism.
For application or request scope, component subscriptions, and first-frame
readiness, read [references/i18n.md](references/i18n.md#service-and-presentation-ownership).
For models already using live translation capabilities, read
[references/i18n.md](references/i18n.md#live-translated-model-values).
For selection, persistence, and recovery, read
[references/i18n.md](references/i18n.md#locale-lifecycle-and-selectors).

## Formatting boundary

Use the existing formatter with raw values and its declared locale policy.
For locale-dependent formatting, money contracts, time zones, and date arithmetic,
read [references/i18n.md](references/i18n.md#formatting-boundary).

## Catalog and review changes

Approve source-language meaning before translating it. Preserve the established
register, regional variant, script, protected forms, and terminology
distinctions. Review adjacent labels, actions, validation, and notifications as
one path; do not import another application's term list or locale set.

Update every required locale through the existing catalog workflow. When a
translation management system generates the catalogs, the local copies are
read-only: change keys and values in that system, and report the pending
external change instead of editing generated files. Track pending translations
explicitly and clear pending state after required values exist. Record automated
translation as draft through the existing review workflow, or in the handoff
when no review-metadata system exists. Only recorded qualified review changes it
to human-reviewed; no new metadata format is required. Structural validation
does not prove translation quality.

Keep selector entries, endonyms, fallback locale, and persisted preferences
consistent with supported locales. Development modes that display keys stay
out of production selectors and persisted preferences.

## Verification

Each project may define its own localization verification set and tools.
Use its declared checks and select additional evidence only for the changed
contract. This skill does not require a particular catalog validator, local
review-metadata format, or test runner. Report unavailable checks and the
behavior left unverified rather than claiming they passed.

Where the project uses catalogs and typed consumers, check applicable key
coverage, non-empty values, placeholder parity, supported locales, and affected
types through its existing tools. Check translation-review metadata where the
project tracks it. Inspect residual displayed literals and classify intentional
ones. Verify fallback, interpolation, live updates, and selector/text agreement
where the changed contract supports them.

For constrained layouts, inspect the source language and representative
supported locales in the affected compact and wide layouts. Include long-text
and non-Latin cases when present in that locale set, and pseudo-localization
when supported by the project's tools. Do not add supported languages solely
to satisfy this verification guidance.

## References

- For typed messages, interpolation, live locale ownership, remote-message resolution, runtime-owned display text, translated model getters, catalog review, and locale verification, read [references/i18n.md](references/i18n.md).
