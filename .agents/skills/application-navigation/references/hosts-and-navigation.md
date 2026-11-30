# Hosts and navigation

## Contents

- Ownership boundaries
- Typed intent execution
- Route binding
- Access redirects
- Flow classification
- Back, Close, and replacement
- Host settlement
- Native links and direct entry
- Verification boundaries

## Ownership boundaries

Keep destination choice in the application navigation contract and platform execution in the router adapter, because renderer access does not confer domain ownership.

| Owner | Responsibility |
| --- | --- |
| Navigation Node | Closed semantic destinations, pending intent, admission, and acknowledgement |
| Router adapter | Destination-to-URL conversion, native links, router calls, and router-specific history behavior |
| Flow classifier | Classification of current and destination routes using the same route rules |
| Host bridge | Execution and settlement of typed intent, including required removal of an earlier flow |
| Route binding | Explicit Surface and presentation-host selection |
| Surface | Parameter decoding, access declaration, semantic title, runtime binding, and content |
| Router access boundary | Applying the runtime-owned access decision before protected content renders |
| Layout host | Bounds, placement, focus, dismissal, keyboard policy, safe area, and scroll ownership |

Keep router hooks, browser globals, and route strings outside the Navigation Node. Keep destination choice, access policy, and domain calculations outside the host bridge.

A host adapter may import its platform framework, React, and the public runtime contract it executes. Domain implementation and transport drivers remain outside that boundary.

## Typed intent execution

Trace navigation through the existing owners instead of introducing another dispatcher:

1. A domain action settles and publishes a typed semantic destination.
2. The router adapter converts the destination to its native URL representation.
3. The flow classifier classifies the current route and converted destination.
4. The host bridge performs any required old-flow removal.
5. The host bridge executes the router operation.
6. The declared host settlement acknowledges the exact intent.

Keep admission policy explicit. In a single-pending-intent contract, a second dispatch returns the declared busy outcome rather than silently replacing the first intent. Do not add ordered delivery unless a workflow requires a queue.

Deduplicate repeated observation by intent identity, because a later intentional visit to the same destination is a different operation. Remounts and repeated effects may observe the same pending intent.

Preserve the existing failure contract. For a contract that retains failed intent, report host rejection without acknowledging success. Do not introduce automatic retries or clear pending intent merely because the router call returned.

## Route binding

Pass actual raw router parameters to the selected Surface, including when its schema accepts an empty object, because the Surface owns the interpretation of route input.

The component names below illustrate application-owned contracts; they are not Frond exports.

**Do**

```tsx
<AdaptivePage>
  <SurfaceHost surface={OrdersSurface} rawParams={rawParams} />
</AdaptivePage>
```

**Do not**

```tsx
<AdaptivePage>
  <SurfaceHost surface={OrdersSurface} rawParams={{}} />
</AdaptivePage>
```

The second example discards router input before the owning schema sees it.

Select one adaptive host in the route binding from the first render. Let that
host change geometry on resize without replacing the route or form owner. Do not
add Surface layout metadata, a Surface-ID lookup, or a pathname dispatcher to
make the same selection elsewhere.

A route-family host may retain its shell while the router changes the child Surface. Read the active child from router state rather than mirroring it in local state.

Forward router focus through the existing Surface activation contract. Route bindings do not enumerate runtime Nodes or coordinate refresh.

## Access redirects

Apply access denial through the router access boundary before mounting protected content, because decoding protected parameters first can disclose whether those parameters are valid.

Keep three responsibilities separate:

- The Surface declares its access requirement.
- Runtime-owned policy evaluates the settled session result and returns allowed or a closed redirect destination.
- The router access boundary applies that decision using the router's supported guard or redirect primitive.

Access denial is router lifecycle rather than an ordinary user navigation intent. Do not route it through a pending-intent queue or let the Surface inspect credentials.

A public access declaration can resolve to allowed through the same policy. Platform adapters may differ without changing the semantic destination or Surface contract.

## Flow classification

Classify current and destination routes through the same function, because a separate semantic-destination flow map can disagree with converted URLs.

Use router path and parameters for the current route. Use the converted path and parameters for the destination. Extend the existing classifier when adding a routed child.

Include an entity ID when different entities are separate flows. An Order detail and its supporting preview can share one flow for a given Order; another Order ID can identify another flow even when the pathname shape is identical.

Derive the originating page from the router's retained route tree where supported. Do not maintain a second history stack.

Keep local controls local when they have no navigation contract. Expanding a section or changing a form's internal verification step does not itself require a browser entry.

## Back, Close, and replacement

Define logical Back, browser history, and Close independently, because visible hierarchy and recorded visits can differ.

| Operation | Expected distinction |
| --- | --- |
| Logical Back | Return to the logical parent or invoke an internal step action |
| Browser Back and Forward | Follow entries recorded by the router |
| Main Close | Exit the whole flow using its retained origin or fallback |
| Supporting-overlay Close | Dismiss that overlay while retaining its parent |
| Flow replacement | Remove the previous flow from the new flow's Back path while retaining the originating page |

Logical Back should not push a duplicate visit to the parent. Hiding a supporting overlay's Back arrow does not disable browser Back.

For replacement, remove the earlier flow through the router adapter and wait for the required removal settlement before opening the next flow. A simple push can leave a deep step from the earlier flow underneath the new one.

Closing a flow should not push another copy of its originating page. Browser Forward may still revisit an entry when the router's history contract preserves it.

Keep a supporting overlay distinct from replacement. Parent retention belongs to the host lifecycle rather than reconstruction of the parent form after dismissal.

## Host settlement

Distinguish router acceptance, route commitment, exit completion, and physical removal where the installed platform exposes separate phases, because acknowledgement at the wrong phase can race a later transition.

Use supported completion signals rather than guessed delays. Inspect the installed router API and active compatibility patches before changing removal or acknowledgement timing.

When route-removal prevention delays browser navigation, preserve the browser entry selected by that navigation. Let the router own browser-history writes.

Treat loss of route focus separately from dismissal. A covered route must not remove the newly focused destination merely because it became inactive; a retained overlay may reopen when focused again.

Keep Close available while Surface content is pending, invalid, or failed. Those content states do not create another presentation lifecycle.

## Native links and direct entry

Render a real platform link backed by the existing semantic destination contract, because a click-only control loses browser behavior.

Preserve accessible naming, keyboard activation, link previews, copying, modified clicks, and new tabs. Ordinary in-app activation may dispatch typed intent; a new browsing context follows the native URL.

Handle external links through the platform contract. Do not apply internal flow replacement to an external link merely because it originated inside an overlay.

Define reload and direct-entry behavior separately from in-app navigation. If the URL omits the background page, the URL alone cannot recover an arbitrary originating page.

Use the established fallback when retained origin is absent. Verify the router's persistence behavior before claiming that browser history preserves the full in-memory route tree.

## Verification boundaries

Choose evidence for the changed boundary:

- URL-conversion tests prove destination conversion.
- A real bridge or lifecycle harness proves repeated observation, dispatch, failure, and acknowledgement.
- Rendered host checks prove retention, focus restoration, and dismissal after exit.
- Browser journeys prove modified clicks, direct entry, reload, Back, Forward, and replacement history.

Include a deep-step replacement and a direct-entry dismissal when those contracts change. Report unchecked journeys explicitly; a correct final URL does not prove the path through history.
