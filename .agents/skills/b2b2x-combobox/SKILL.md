---
name: b2b2x-combobox
description: Build or review B2B2X wallet selectors using the shared searchable combobox. Use for asset and currency pickers, account or network selectors, status filters, and other single selections from known options.
---

Use [SearchSelect](../../../frontend/src/SearchSelect.tsx) for selection from a known list. Use [ValidatedPicker](../../../frontend/src/FormValidation.tsx) when the enclosing form uses `ValidatedForm`. Extend the shared component if multiple screens need a missing capability. Avoid native selects, free-text fields for known choices, and screen-specific combobox implementations.

Build currency options with [assetOption](../../../frontend/src/AssetIcon.tsx) so the selected value and list use the same asset icon. Source codes from the app's catalogs or existing data for that scope, and pass the canonical option value to the filter or form. In paginated views, source options independently of the current page wherever possible. For optional filters, include a localized unfiltered option such as “All assets.”

Keep the selected value, accessible field label, and translations in the owning screen. Pass `id` or `labelledBy` to connect the visible label. Use existing shared keyboard, search, focus, and popup behavior. Check keyboard selection and that the chosen value reaches the form or filter.

Use text inputs for open-ended values such as transaction IDs, date pickers for date ranges, and an existing multi-select pattern for workflows that deliberately select multiple items.
