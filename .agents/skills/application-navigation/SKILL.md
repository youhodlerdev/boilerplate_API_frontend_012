---
name: application-navigation
description: Defines route destinations, flow identity, Back, browser history, Close, deep links, access redirects, and runtime-to-router bridges. Applies when navigation entry, exit, route binding, or settlement behavior changes; excludes local controls without a navigation contract.
metadata:
  ui-vault-group: frontend
---

# Application navigation

## Transition contract

Classify the destination as a page, a separate flow, a routed step, a supporting
overlay, or local state. Presentation does not determine classification:
a dialog can contain a routed step or an interaction with no URL contract.

Record destination parameters, flow identity, logical parent, originating page,
Close destination, and direct-entry/reload behavior. Include dynamic entity IDs
in flow identity when instances of the same route family are separate flows.

Define these outcomes separately:

| Operation | Contract to establish |
| --- | --- |
| Logical Back | Parent or internal step, even when browser history differs |
| Browser Back and Forward | Entries actually recorded by the router |
| Close | Exit the flow or dismiss a supporting overlay with its parent intact |
| Direct entry and reload | Established fallback when in-memory origin is absent |

Trace links, navigation actions, domain completion, access redirects, and entry
from another flow. For flow replacement, establish how the prior flow leaves
the Back path while the originating page is retained. Do not infer retained
page context after reload from a successful in-app transition.

For choosing Back and Close outcomes, read
[references/flow-examples.md](references/flow-examples.md).

## Ownership

| Concern | Owner |
| --- | --- |
| Semantic destination and parameters | Application navigation contract |
| URL conversion, history, and native link behavior | Router adapter |
| Current route and route-family classification | Router state and one flow classifier |
| Surface selection and presentation host | Route binding |
| Access redirects | Router access boundary |
| Typed intent execution and settlement | Host bridge |

A Surface is the page or screen content contract, independent of whether its
host presents it as a page, centered dialog, drawer, or sheet.

Extend the existing destination, classifier, adapter, and route binding instead
of adding another route registry or pathname dispatcher. Classify current and
destination routes through the same classifier using router path and parameters
for the current route and converted path and parameters for the destination.
A separate semantic-destination flow map can drift from actual URLs.

Derive active route state from the router. Keep a transition local when it has
no navigation contract. Select one adaptive host in the route binding from the
first render. Let that host change geometry on resize while preserving route
identity and form ownership. A family host may remain mounted while its routed
child changes.

## Links and host execution

Use the adapter's native link behavior, including an accessible name, modified
clicks, new tabs, and direct URL loading on platforms that support them.
An unconditional click handler that replaces native navigation loses those
semantics even when ordinary clicks reach the correct destination.

A host bridge executes typed intents that require router access. Inspect the
real bridge before changing dispatch, acknowledgement, completion, or delayed
route removal. For bridge lifecycle changes, read
[references/bridge-lifecycle.md](references/bridge-lifecycle.md).

Check the installed router API and any active compatibility patch before
changing completion or removal behavior; helper assumptions do not establish
the platform lifecycle.

## Verification

Select affected journeys rather than imposing a full suite on every route:
same-flow logical Back, browser Back and Forward, Close then browser Back,
supporting-overlay dismissal, flow replacement from a deep step, direct entry,
reload, local state, and compact/wide continuity.

For bridge changes, prove dispatch and settlement through the real host boundary
or its lifecycle harness. Report journeys actually checked and evidence gaps;
URL-conversion tests alone do not establish history or bridge behavior.

## References

- For router, Surface, access, flow, and host-bridge ownership, read [references/hosts-and-navigation.md](references/hosts-and-navigation.md).
