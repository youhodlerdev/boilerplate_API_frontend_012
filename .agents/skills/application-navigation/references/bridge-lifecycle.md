# Bridge lifecycle

## Trace the boundary

Trace a typed intent through URL conversion, flow classification, router
execution, route binding, and settlement back to the intent owner. Keep access
redirects on their router access path.

Use the real bridge and adapter, or their lifecycle harness with controlled
router completions. A conversion-helper mock proves URL shape, not dispatch
deduplication, acknowledgement, or route removal.

## Repeated observation

Publish one intent and observe it twice before router completion. Expect one
execution for that intent and its declared settlement. Deduplicate by intent
identity rather than destination alone: a later intentional visit to the same
destination is another operation.

Keep in-flight bookkeeping at the bridge. Do not copy active route state into a
feature to suppress repeated effects.

## No-op and failure

Exercise a destination already active under the adapter's equality rules.
A no-op still settles the intent; otherwise its publisher can remain pending
without a router transition capable of completing it.

Exercise router failure. Verify failure reaches the intent owner through the
declared settlement path. Use controlled completion or failure rather than an
arbitrary timer.

## Completion and removal

Distinguish router acceptance, route commitment, host exit completion, and
physical removal when the installed adapter exposes separate phases. Settle at
the phase promised by the contract without inventing platform guarantees.

For animated removal or retained parents, verify the selected route remains
available until the exit contract permits removal. Preserve focus restoration
and parent state across dismissal. Inspect the installed API and active patch
before changing this timing boundary.

## Evidence boundary

Report conversion, bridge lifecycle, rendered host behavior, and actual browser
history separately. A lifecycle harness does not prove modified clicks or
browser Forward; a screenshot does not prove failure acknowledgement.
