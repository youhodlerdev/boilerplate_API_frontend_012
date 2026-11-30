# React consumption

## Contents

- Hook selection
- Notification breadth
- Arguments on mount
- Action channels

## Hook selection

Select the hook by what the component consumes, because each hook subscribes
to a different part of the node's state.

| Consumption | Hook |
| --- | --- |
| Ready content that may suspend | `useNode`, or `useNodes` for independent siblings |
| Ready content plus busy state, operation failure, or validity | `useNodeState` |
| Every phase rendered inline, without Suspense or an error boundary | `useNodeRead`, matched over its tagged read |
| Commands such as retry, refresh, release, or evict without reading the result | `useNodeControls` or `useNodesControls` |

- Do not mix `useNodeRead` with a Suspense read of the same node in one
  component, because the Suspense read throws before the inline phases render.
- `useNodeControls` does not read the result, so it creates no Live demand and
  does not boot the node.
- Grouping and fixed key sets follow "React read groups" in the
  environment-and-hosts reference.

## Notification breadth

A hook re-renders on runtime changes only; nested observable fields follow the
`observer` rule in this skill's "React boundary".

- Frond 0.5: `useNode` returns `useNodeState(...).node`, so status-only
  changes such as an operation starting re-render it as well.
- Frond 0.6: `useNode` and `useNodes` use result-mode stores that skip
  status-only notifications; they re-render when the node, result, args, or
  dependencies change, including a shared-reference `patchResult`. Use
  `useNodeState` to render busy state, operation failure, or validity.

Do not rely on either breadth for correctness: read status through
`useNodeState` when the component renders status.

## Arguments on mount

A hook boots an `Unwired` or `Idle` node. With unchanged arguments it does not
refresh a node that is already Ready, so remounting, returning to a route, or
regaining focus is not an activation refetch. Route that through a
dispatch-only bridge as "Host activation bridges" in the environment-and-hosts
reference describes.

An argument update is different: on a Ready node with a refresh driver, the
update runs that refresh.

Arguments that differ under the same key behave differently on mount:

- Frond 0.5: a freshly mounted hook adopts its render arguments without
  comparing them with the Ready node's current arguments. Only a later change of
  this hook's own arguments submits an update, and so can refresh.
- Frond 0.6: on a genuine first mount, the hook compares its arguments with
  the Ready node's latest arguments and submits one update when they differ, so
  the last mount wins. That update can refresh a Ready node. An effect replay is
  not another first mount, and equal arguments submit nothing.

## Action channels

Dispatch from React through the channel whose failure the component owns, as
"Action failure channels" in the `frond-node-mechanics` skill's actions
reference describes.
