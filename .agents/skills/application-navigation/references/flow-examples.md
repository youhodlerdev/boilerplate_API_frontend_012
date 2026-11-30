# Flow examples

## Routed parent and child

A page opens a preferences flow, then its language step. Logical Back from the
language step returns to preferences. Browser Back and Forward follow recorded
entries; they are not aliases for logical Back.

Closing the flow returns to its originating page when the contract retains it.
A direct visit to the language step has no captured origin and uses the
established fallback. Do not synthesize an origin from arbitrary browser history.

The same step can use a wide dialog and a compact sheet. Resize while editing:
the route, active field, and form owner remain while host geometry changes.

## Supporting overlay

A record detail opens a share preview. Closing the preview dismisses only the
preview and retains the detail's model and local form state. Closing the whole
flow has its own destination.

Where the router removes covered routes by default, retention belongs to the
host's lifecycle contract. Do not reconstruct the underlying form from browser
Back to simulate retention. Route removal follows the ordinary exit lifecycle.

## Flow replacement

A user enters a multi-step flow from a page, then chooses another flow from its
third step. When the agreed operation is replacement, retain the page anchor
and remove the old flow from the new flow's Back path. A simple push can leave
the old third step underneath the new flow.

Distinguish replacement from a supporting overlay, which retains its parent.
Include direct entry in expected results because it has no retained page anchor.

## Dynamic identity

Two detail routes for different record IDs may share a route family but belong
to different flows. Keep the ID in the classifier's identity when history
policy depends on it; pathname shape alone loses that distinction.

## Internal step

A form switches from entering an address to verifying a code without changing
its navigation contract. Keep the step in the form owner. Logical Back can
invoke the edit action while browser Back still leaves the route.

Add a routed step when deep linking, history, or an established destination
contract requires it, rather than because visible content changed.
