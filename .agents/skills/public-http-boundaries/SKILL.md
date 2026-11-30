---
name: public-http-boundaries
description: Defines backend HTTP/RPC contracts, request admission, trust, and failure classification. Applies to server API schemas, gateway handlers, error middleware, forwarded metadata, request limits, and HTTP/SSE relays; excludes frontend API consumption, client state, and UI validation.
metadata:
  ui-vault-group: backend
---

# Public HTTP boundaries

- For published schemas, error codes, or wire compatibility, read [references/contracts.md](references/contracts.md).
- For outbound HTTP, SSE relays, or opaque passthrough bodies, read [references/relays.md](references/relays.md); passthrough rules do not apply to handlers that construct their own typed responses.

## Request admission

- Allowlist public operations, methods, and batch forms before dispatch; mounting a framework router can otherwise publish operations the edge policy did not intend to expose.
- Reject cheap policy violations before body consumption, session verification, or upstream allocation when their decision needs none of that work; framework context construction may run before body parsing.
- Bound raw input size and perform cheap shape admission before expensive synchronous decoding or refinement, because an asynchronous deadline cannot preempt a blocking validator.
- Treat request rate, body bytes, batch fan-out, concurrent work, and open connections as separate controls; one small request can allocate many long-lived upstream operations.
- Enforce body limits during consumption as well as from declared length, because undeclared-length bodies bypass a length-only check.
- Define admission scope and saturation response per control; a process-local limit protects one replica, while an ingress-wide limit needs an owner across replicas.
- Apply the public error and header policy to pre-dispatch rejection and fallback responses too, because these paths bypass handler formatting.

## Trust

- Derive client network identity from the direct peer and an explicit trusted-proxy chain policy; caller-supplied forwarding headers do not establish that identity.
- Use the same derived client network identity for admission and forwarding, because separate derivations let a caller evade one control while influencing the other.
- Treat Origin, CORS, and Fetch Metadata as browser abuse controls rather than sender authentication; a non-browser caller can supply those headers.
- Separate correlation validity from correlation trust: validating a caller's
  request ID for length and allowed characters makes it safe to carry, but does
  not make it an authenticated identity or an acceptable sampling key. Use a
  trusted retention key, the value used to decide which logs or traces to keep,
  for retention decisions callers should not control.

## Classification ownership

- The classes themselves, and what the frontend does with each, are the `failure-classification` skill; the error shapes on the wire are `contract-design` rules 7 and 13.
- Classify failures once at the owning HTTP/RPC boundary; downstream middleware preserves a completed classification instead of walking diagnostic causes for a replacement.
- Remap only the immediate diagnostic cause of an unclassified internal wrapper,
  and only when that cause is not a classified boundary error. Leave the wrapper
  unchanged when its cause is already classified; do not promote that cause or
  recursively walk deeper causes to select a different public outcome.
- For example, a tRPC remapper considers only `INTERNAL_SERVER_ERROR` with a defined cause that is not a `TRPCError`; it preserves non-internal codes and any `TRPCError` cause. These checks establish eligibility, not permission to recursively unwrap causes or remap an internal error already classified by an earlier owner.
- Keep transport status and encoded public error code consistent after projection; formatters that independently classify a cause can make the envelope disagree with the status.
- Preserve uncertainty after a write may have committed; a failed response or later enrichment failure does not prove that the write was refused.
- Replay mutations or advertise retryability only when replay is safe under the operation's semantics or a verified upstream deduplication contract; forwarding an idempotency key alone does not prove deduplication.

## Boundary evidence

Exercise the real edge and formatter with a controlled downstream leaf; invoking a handler directly does not prove dispatch, framing, or rejection behavior.

- Keep access and operation expectations independent of the router being tested, because deriving both from the implementation makes accidental exposure pass.
- Cover early rejection without upstream allocation, declared and undeclared body overflow, batch fan-out, and saturation followed by a successful request; count upstream work as well as checking response status.
- Preserve a classified outer error despite a misleading diagnostic cause and
  leave an internal wrapper unchanged when its cause is already classified.
  Exercise eligible immediate-cause remapping for an unclassified internal
  failure; assert both status and public error code in each case.
- For keyed writes, verify the actual deduplication behavior and the public result when the response fails after commit, because a key-presence assertion cannot establish retry safety.
