---
name: failure-classification
description: "Classifies every way a frontend or backend-for-frontend operation can end other than plain success (answer, refusal, invalid input, session demand, transport failure, unknown outcome, defect, cancellation) and gives each class one classifier, channel, presentation, retry rule and reporting rule. For prompts like \"is this an error or a state\", \"what do we show when this fails\", \"is this retryable\", \"should we report this\", \"the backend message is on screen\". Schema shapes are contract-design; this is what each ending means and who handles it."
metadata:
  ui-vault-group: shared
---

# Failure classification

An operation that does not plainly succeed ends in exactly one of the classes
below. The class decides who classifies the ending, which channel carries it,
what the screen shows, whether retry is offered, and whether it is reported.
Getting the class wrong is how a screen shows an English backend message,
retries a payment, or reports a typo as an incident.

How to shape the schemas is the `contract-design` skill (rules 4, 7, 8 and 13).
The order of work is `contract-first-delivery`. This skill names the classes
and the rules that hold across both sides. A departure from one of its rules is
written as `contract-design` asks: where the procedure is declared, naming the
rule and the reason.

## The classes

| Class | Example | On the wire | Frontend channel | Screen and retry | Reported |
| --- | --- | --- | --- | --- | --- |
| Answer | code `Invalid`, feature `Unavailable` | output variant | the result | its own state | no |
| Refusal | `PaymentAlreadySettled` | declared error of this procedure | typed outcome, matched by tag | copy keyed by tag; the user changes something | no |
| Invalid input | amount above the limit | the validation error, declared by each procedure whose input the user enters | form field state | field copy keyed by code; correction | no |
| Session | unauthenticated, step-up required, forbidden | shared session error | the session owner, not the caller | sign-in or challenge, then the same command once more with the same input; forbidden: access copy, no retry | no |
| Transport | offline, rate limited, upstream unavailable, a request that never left | shared transport error, or none | operation failure | generic copy keyed by class; a read retries, after `retryAfterMs` when given; a mutation retries only if it never left | logged by the BFF |
| Outcome unknown | a sent mutation's reply was lost or cut off | declared error, or none | closed workflow disposition | a checking state; reconcile before any resend | no |
| Defect | an exception from our own code, impossible state, an undecodable response | shared `Unexpected`, empty | runtime sink and error boundary | generic fallback; a read may be retried; a sent mutation is reconciled, never resent | once, where owned |
| Cancellation | the user left, a newer search superseded this one, before any mutation was sent | none | runtime cancellation | nothing | no |

"None" on the wire means nothing decodable arrived and the frontend's
transport client produces the class itself.

**A mutation that was sent.** Once a mutation's request may have left, only a
decoded reply says what happened on the server: an answer, a declared error, or
a session or transport error the BFF chose knowing the upstream was not
reached. Every other ending, whichever row it falls in (cancellation, a client
deadline, a dropped connection, an undecodable reply), leaves the screen in
outcome unknown: it checks state before any resend. An undecodable reply is
still reported as a defect (rule 3). When the transport client cannot tell
whether the request left, it counts as sent.

- **Answer** is not a failure. A question's "no" and a feature that is off for
  this viewer are variants of the output (`contract-design` rules 4 and 8). A
  command sent while the feature is off is a refusal.
- **Refusal** is the procedure's own declared list (`contract-design` rule 7).
  Its payload carries only what the caller acts on.
- **Invalid input** has one shape for the whole project, built from the input
  schema's issues and declared by each procedure whose input the user enters,
  so the field reads the same whichever side caught it (`contract-design` rule
  13). An id or cursor the client got from the server and sent back
  malformed is a defect, not invalid input.
- **Session** is shared because no single procedure owns it. A step-up or
  challenge carries what the challenge needs; after it passes, the original
  command is sent again with its original input and request identity. If the
  input held something that expired during the challenge (a fee preview, a one-time
  code), the resent command fails with its own refusal and the user starts
  again; the client never refreshes it silently.
  Forbidden has no recovery the caller can run: the screen says access is
  missing and offers no retry. A gap the user can close (an identity
  check not yet passed) is a step-up, not forbidden.
- **Transport** is shared and never declared per procedure. A failure before
  the request left is transport; it never touched the server. A network error
  from `fetch` is transport, not a defect: it is the platform reporting the
  wire, not a bug in our code.
- **Outcome unknown** is a mutation that was sent and has no definite answer.
  The caller checks state; it never resends blindly. Resending the same input
  is allowed only under the backend's idempotency contract.
- **Defect** is a bug. Nobody chose it, so nothing downstream matches on it.
  The BFF keeps the cause in its report; the wire carries no detail.
- **Cancellation** is not a failure and never shows as one. A deadline the
  client set is not a cancellation: it is transport before the request left,
  and outcome unknown for a mutation after.

## Rules

### 1. One class, one channel

Each ending belongs to one class, and one channel carries it. A refusal shown
as a field error and also thrown to an error boundary has two recoveries that
disagree.

### 2. Classify once, where the ending is first seen

The BFF classifies an upstream ending at its edge. The frontend's transport
client classifies what arrives on the wire, and it is the one place that reads
the HTTP status, the decoded body and the platform's network errors to do so.
Everything after them matches on the class. Nothing downstream classifies
again from message text, HTTP status or the JavaScript error class; the
transport status is derived from the class, never chosen at the throw site.

Classify by what is known. After a mutation reached the upstream, a lost reply
is outcome unknown, not a defect and not transport.

### 3. What does not decode is a defect

An error or a response that fails to decode against the contract is a defect,
never a guessed class and never "no error". One exception is decided by the
transport client before decoding: a body that is not the BFF's at all (an HTML
page from a proxy or gateway, with a gateway status) is transport. For a sent
mutation the defect is still reported, and the screen reconciles (see "A
mutation that was sent"). At the BFF, an upstream value outside a set the
contract closes fails loudly at the edge; the fix is a contract change, never a
free string.

### 4. No error text from the wire reaches a screen

Copy for an ending comes from the class and its tag or code, through the
project's localization owner. Data the user or another system wrote (a name, a
note, a title) is content, not copy, and is shown as the contract carries it.
The map from class to copy is exhaustive over the closed union and returns
localization keys. A message in an error is diagnostics for operators at most,
and user-facing copy never crosses the wire (`contract-design` rule 2).

### 5. Retry comes from the class

The frontend derives whether to offer retry from the class, using the table
above. A `retryable` flag on the wire is a second source for the same fact.

The backend decides retryability by choosing the class. A mutation whose
replay is not proven safe ends as outcome unknown or as a refusal, never as
transport (`public-http-boundaries`).

### 6. Only defects open exception reports

A defect is reported once, at the boundary that owns its handling, with its
native error, stack and cause. Every other class is expected and never opens
an exception report; it may be counted. Transport failures are also logged by
the BFF at its edge, where the upstream is known, as a log line or a metric,
not as an exception report.

### 7. A defect never becomes a state

No catch-all turns a defect into an empty list, a default value, "not found" or
a declared error. Recovery is for expected uncertainty from outside: the user,
the network, an upstream. A broken internal contract fails loudly.

### 8. Shared means session, transport and defect only

The validation error has one shape for the project, but each procedure whose
input the user enters declares it. Everything else is per procedure. One global
error union that every procedure may fail with hides which states each screen
must build, and every screen ends up with a generic branch that swallows the
next new error.

## By construction

Each rule names the check that fails when it is broken. A rule with only review
behind it is marked so; add the check rather than relying on review.

| Rule | Fails at | How |
| --- | --- | --- |
| A handler fails only with its declared errors | typecheck | the handler's error type is the procedure's declared list |
| Every class and tag has copy | typecheck | exhaustive match (`satisfies never`, or the repo's matcher) |
| Undecodable is a defect | decode | the transport client decodes errors with the contract; no fallback branch |
| Every declared error has a state | test | a scenario per declared error, rendered by the frontend's tests |
| No wire error text on a screen | lint | a rule on display sinks rejecting `error.message` (below) |
| One class, one channel | review | none yet |
| Classify once | review, and BFF tests | wire tests assert status and code together |

A Biome GritQL rule after a project hit rule 4 twice, on public pre-login
forms. List the sinks your project displays text through; Biome 2.4 flags
`form.setError('root', {message: error.message})` and
``toast.error(`Failed: ${error.message}`)``, and passes a tag or a localization
key:

```grit
engine biome(1.0)
language js

`$sink($args)` where {
  $sink <: or { `setError`, `$_.setError`, `toast`, `toast.error` },
  $args <: contains `$_.message`,
  register_diagnostic(span=$args, message="An error's message is not copy. Map its class to a localization key.", severity="error")
}
```

The rule covers calls only. It misses text rendered straight into JSX
(`{error.message}`), so review for that or add a JSX pattern, and it can flag a
form library's own field errors (`errors.email.message`), which are client copy
from the input schema, not wire text; scope the sinks to exclude them.

## Where the mechanics live

Load these where the project has them. When one is absent, the class table
still holds.

- `contract-design`: error, variant and validation-error schemas.
- `contract-first-delivery`: scenarios for every declared error.
- `public-http-boundaries`: backend classification and status projection.
- `frond-form-workflows`: Frond channels, acceptance, retry identity, locks.
- `frond-resource-models`: Resource failure and retained data.
- `frond-node-mechanics`: ready-node versus handle action result mechanics.
- `application-observability`: where and how a defect is reported.
- `application-localization`: the copy keyed by class and code.

## Gotchas

- An error shape with a `message` on every variant gets that message rendered.
  It happened on login and password recovery while every other branch of the
  same function already mapped to keys.
- `requestId` in an error body is a correlation id; it travels in a header.
- A presentation map whose fallback branch also catches a declared error
  without copy hides a missing state. Keep the fallback for defects only.
- Treating `undefined` from a lenient error reader as "no error" drops the
  failure; it is a defect.
- An HTTP 409 is not a refusal by itself. The status follows the class; reading
  the class back from the status loses which refusal it was.
