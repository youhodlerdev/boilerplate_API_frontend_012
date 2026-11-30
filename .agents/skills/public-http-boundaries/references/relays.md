# HTTP and streaming relays

## Egress

- Select upstream origins from trusted configuration and map admitted operations to them; caller input can supply validated parameters without selecting an arbitrary destination.
- Disable redirects or validate every redirect under the same egress and credential policy, because an allowed initial origin does not constrain the next hop.
- Forward request and response headers through explicit allowlists. Remove standard hop-by-hop fields and fields nominated by connection-token headers even when allowlisted, because dynamic nominations override a static forwarding policy.
- Rebuild routing and forwarding metadata from the selected destination and trusted request policy; copying incoming Host or forwarding chains transfers routing authority to the caller.
- Forward credentials only where the selected upstream contract requires them; an authenticated gateway call is not permission to forward credentials to another origin.
- Generate browser response policy locally rather than inheriting upstream CORS headers, because the relay owns the browser-facing trust boundary.

## Opaque bodies

- Preserve backpressure by forwarding bytes as consumed rather than buffering or parsing opaque bodies; apply the admitted route's byte budget to the forwarded stream.
- Keep body bytes consistent with content encoding, length, validators, and range metadata; if the HTTP client decompresses or transforms bytes, remove or recompute metadata that describes the original representation.
- Preserve bodyless method/status semantics instead of attaching an upstream body where the public protocol disallows one.
- Construct a fresh response and body for each fallback and for any response whose headers, nonces, or body consumption depend on the request, because a consumable body reused across requests can already be locked or exhausted.

## SSE and subscriptions

- Account separately for setup capacity, active connection capacity, open deadlines, idle deadlines, and permitted connection lifetime; a unary request deadline is not automatically a streaming lifetime policy.
- Hold the active-connection permit and its resources through body completion, failure, or consumer cancellation rather than releasing them when headers or an iterator are returned, because setup completion leaves upstream work alive. Release exactly once, including failed setup before a body exists.
- Define the reconnect contract as replay, reconciliation, or tolerated loss. Reopening SSE alone cannot recover events sent during a gap without upstream sequence or replay support.
- Close the snapshot/subscription gap using the upstream protocol: obtain an atomic snapshot cursor and replay subsequent events, or subscribe and buffer before reading the snapshot. Specify ordering and duplicate handling.
- Keep cancellation, lifetime expiry, and source termination independent of accepted payload delivery, because filtering every event can leave the consumer awaiting its next value indefinitely.
- Keep iterator teardown callable while `next()` is pending, because an async generator can queue `return()` behind that pending read. Signal the underlying cancellation capability before awaiting teardown when that is how the read unblocks; classify expected abort-related close rejection separately from unrelated cleanup failure.
- Bound reconnect opens as well as the initial open, because a retry hidden inside an iterator can bypass the original setup deadline.
- Reconnect only declared healable drops, bound consecutive drops and backoff, and stop reconnecting after cancellation. If delivered progress resets the retry budget, define progress at the contract's delivery boundary rather than counting connection opens or rejected elements.
- Keep malformed-event policy specific to the subscription contract; a relay may drop a rejectable input element while invalid internally produced output can terminate the subscription.

## Relay evidence

Use a local upstream with the production transport adapter when changing relay behavior; a client mock cannot prove its byte, header, or iterator behavior.

- Cover a disallowed destination, a redirect outside egress policy, a connection-token nomination of an allowlisted header, and decompressed bytes with stale representation metadata.
- Cover overflow without declared length, a slow consumer, and two requests receiving independently consumable fallback bodies.
- Cover cancellation while awaiting output after every incoming event was filtered, idle iterator teardown, reconnect-open expiry, and a new subscription after the previous one ended.
- Assert that connection capacity remains occupied after setup and becomes available once the body terminates; checking only the handler's return misses the lifetime mismatch.
