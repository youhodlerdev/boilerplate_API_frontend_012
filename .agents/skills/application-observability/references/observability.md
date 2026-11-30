# Observability

## Contents

- Reporting startup and lifetime
- Failure ownership
- Error messages
- Native errors and grouping

## Reporting startup and lifetime

Initialize reporting before runtime construction when startup failures need that sink, because a reporter acquired only inside the graph cannot observe graph construction failures.

Keep one provider client owner for bootstrap, runtime diagnostics, application error boundaries, and Surface error boundaries. Reuse that client for other provider capabilities rather than initializing a competing client during Service acquisition.

Decode reporting configuration independently when unrelated application configuration can fail before startup completes. An unavailable optional reporter should degrade to non-delivery without breaking the application's error fallback.

Keep provider configuration, consent, persistence, automatic capture policy, and support readiness with their existing owners. Adding product analytics does not authorize changing those policies.

Register browser hooks and provider subscriptions with the owner of their lifetime. Reuse ordinary cleanup instead of adding replacement runtimes, active flags, or unload flushing without a stated requirement.

When the analytics capability reports a capture result, treat local admission
(queued or accepted) as success and a drop or failure as a visible failure. A
returned capture identifier proves local admission only, never network
delivery. An unconfigured or degraded capability that no-ops by design reports
non-delivery in its public state; it is not a capture failure.

## Failure ownership

Report unexpected failures at the boundary that owns their handling. Preserve typed failures and cancellation semantics rather than turning every rejected operation into an exception report.

Keep validation failures, expected domain rejections, missing data, and expected cancellation on their existing paths. Inspect recovery before classifying cancellation as harmless, because a cancelled operation can still leave the application unusable.

Separate error reporting from product analytics. Failure to deliver optional analytics does not become a new exception report; consumer setup failures and domain failures retain their normal failure owners.

Keep support readiness independent of analytics subscription readiness. When an existing support capability checks availability on invocation, do not replace it with background polling merely to expose analytics state.

## Error messages

Give every tagged error that can reach diagnostics a non-empty, human-readable
message stating what failed, why, and safe diagnostic parameters, because fields
alone can leave the message empty. An existing wrapper may instead rely on a
guaranteed useful, safe inner message; an unknown cause supplies no such guarantee.

Derive the message from existing fields instead of storing a second copy, so
diagnostic text cannot drift from the error data. Keep the existing error
definition pattern rather than introducing another error base.

When the runtime selects the deepest non-empty cause message, chain a vendor
error as `cause` only when its message is useful and safe; otherwise retain it
in an internal non-cause field so the application message wins.

Keep diagnostic messages in reports and logs. Do not pass them from transport or
runtime diagnostics into user-facing presentation; use approved display copy at
that boundary. Do not put backend diagnostic messages in wire payloads
(`contract-design` rule 2). Use the `failure-classification` skill to decide
which endings are reported.

Include the timeout duration and its unit in every application-authored timeout
message, because the failure title needs to distinguish the configured limit.

## Native errors and grouping

Pass the native error to reporting, because replacing it with a generic wrapper discards the original message, stack, and cause chain.

The capability below illustrates an application boundary, not a provider SDK interface.

Do:

```ts
type Reporter = {
  readonly captureException: (error: unknown) => void;
};

function reportFailure(reporter: Reporter, error: unknown): void {
  reporter.captureException(error);
}
```

Do not:

```ts
function reportFailure(reporter: Reporter, error: unknown): void {
  reporter.captureException(new Error(String(error)));
}
```

Preserve runtime node and operation metadata from the diagnostic report. A reporting boundary is not necessarily the Node responsible for the failure.

Preserve a supplied fingerprint for classified runtime failures. Leave unexpected failures on the established exception-detail and stack grouping path rather than merging unrelated failures under one broad wrapper type.

Build fingerprints from stable classification. Exclude arbitrary messages, account IDs, session IDs, and builds, because those values fragment groups or expose sensitive data.

Preserve existing same-object deduplication across reporting paths. Distinct error objects and primitive rejections remain distinct; a synchronous capture failure should not consume an object's reporting opportunity.

Keep reporting non-throwing at the external provider call. That containment does not authorize swallowing the original domain failure or changing its recovery behavior.
