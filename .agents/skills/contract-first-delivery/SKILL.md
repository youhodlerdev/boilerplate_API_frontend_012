---
name: contract-first-delivery
description: "Plans a feature from product design to live backend through the frontend/backend-for-frontend contract, and explains why the order matters: contract from the screens, mocks before live code, the contract settling once the frontend works on mocks, live code that conforms, and one set of scenarios shared by mocks and tests. For prompts like \"how do we start this feature\", \"can the frontend start before the backend\", \"the backend wants to change the contract\", \"where do test fixtures go\", \"when do we switch off mocks\". Schema rules are contract-design; this is the order of work."
metadata:
  ui-vault-group: shared
---

# Contract-first delivery

How a new procedure, or a change to a procedure's shape, between the frontend
and its backend-for-frontend (BFF) usually gets built, and why in that order.
A fix that keeps every procedure's input, output and errors as they are needs
none of this: change the code and its tests. How to shape the schemas is the
`contract-design` skill; this one is about when the contract is written, how it
changes, and what each side builds against it.

This is a default, not a gate sequence. Each step below says what it is for.
When that purpose does not apply, skip or merge the step and say why in the
change, so the next reader knows it was a choice. A small shape change (one
field, one variant) still goes contract, scenarios, both sides, usually in one
change.

A contract that is already live is past stage 4: it changes only for stage 4's
good reasons, through the contract first. Both sides deploy together; old
clients are not covered yet (`contract-design`, "Not covered yet").

Terms:

- **contract** — the input, output and error schemas of the feature's
  procedures, in a package both sides import.
- **scenario** — a named, decoded contract value: one for each variant and
  each declared error of a procedure (`cancelPayment: Cancelled`,
  `cancelPayment: AlreadySettled`), one for each data case a screen renders
  differently (a `null` avatar, an empty list), and one shared set for the
  session and transport endings every procedure can meet. Not the same word as
  an accepted behaviour scenario in `application-golden-path`.
- **mock** — an implementation of the contract that answers with scenarios.
- **live** — the implementation that calls upstream services.

## The idea

Product design says what the user needs to see and do. The contract is that
need written as types. If it comes from the screens, the frontend can build
the whole feature before any backend exists, and the live implementation has
to answer to the screen. If it comes from whatever an upstream returns, the
screen inherits the upstream's names, gaps and quirks, and every later
upstream change ripples into the frontend.

So the usual flow is: screens, contract, mock, frontend on the mock, live code
that matches the mock, then the switch.

## One contract, one set of scenarios

Two tests that each write their own "settled payment" can both pass while the
frontend and the BFF disagree about what a settled payment is. The fix is one
set of scenarios, kept next to the contract and used by everything:

- the mock answers with them;
- frontend unit and component tests render them;
- end-to-end tests select them by name;
- BFF tests drive the live handler from an upstream situation and expect the
  scenario for it, comparing whole values (an error's tag and payload, not
  just its class);
- conformance decodes live responses through the same schemas.

A contract value written by hand in a test, as an object literal or a JSON
fixture, is a second copy of the contract that drifts without anyone noticing.
When a test needs a state no scenario covers, adding the scenario is usually
the right move. A literal that is not a contract value (the input to a pure
helper, a form draft) is not a copy. Scenarios ship
from an entry point production code does not import.

## Stages

### 1. Start from the design

Every state, every refusal the user can see, every action. A state the design
does not show is a question for design, not something to invent in the
contract. When design cannot answer in time, write the states you assumed where
the procedure is declared, as open questions, and keep them in the contract's
change until design confirms them. A feature with no screen (an internal
consumer, a job) starts from that consumer's need instead.

### 2. Write the contract together

Frontend and BFF write it with `contract-design`. It carries one thing the
design never draws: each entity's stable id, which the client needs for
caching, list keys and follow-up calls. From here both sides build against the
contract rather than against each other's code. While the frontend is being
built, the contract moves freely as the screens reveal gaps.

### 3. Mock before live

The mock is the first implementation of the contract. It proves the contract
serves the screens, it unblocks the frontend, and it becomes the reference the
live code is checked against. It earns that role when:

- its values are scenarios built by decoding through the schemas, so it cannot
  drift from the contract unnoticed;
- it covers every variant and declared error, so the frontend builds every
  state;
- it is deterministic, and an entity keeps one id across scenarios;
- something calls every procedure through it and decodes the answers, so it is
  checked by more than the type checker.

A state the mock cannot produce is a state the frontend has not built. Fix the
mock, not the screen.

If a procedure is served before its live code exists, a live deployment needs
a way to refuse it, such as a feature gate closed in live and open on the mock.
When the upstream already exists and fits, mock and live can land together;
the scenarios are still worth writing, because the tests use them.

### 4. Frontend done on mocks: the contract settles

Once the frontend works on every state, changes start to cost both sides, so
the contract settles. (`application-golden-path` uses "settle" for deciding the
contract first; here it means the contract has stopped moving freely.) It can
still change, and staying lean beats freezing a mistake, but a change should
name the reader or constraint behind it:

- good reasons: a screen needs a field or a state it lacks; a field lost its
  last reader; the upstream cannot provide something and design agreed what to
  show instead;
- weak reasons: the upstream returns it differently; it is easier in the
  handler; it might be useful later.

A change goes through the contract first, then the mock, then both sides,
ideally in one change.

### 5. Live conforms

The live implementation is written to the contract, not beside it: make it
work, make it right, then make it fast. When the upstream fits badly, the BFF
absorbs it (mapping, joining, masking) before it asks the contract to move. If
it truly cannot conform, that is a reason to reopen the contract with design,
not to ship a looser shape.

Conforming means the live code passes what the mock passes: its outputs and
errors decode through the contract, and each variant and declared error is
either reachable from a real upstream situation or noted, next to the
procedure, as not reachable yet and why. A state that is neither is a state
the frontend built for nothing.

### 6. Switch to live

Switch once the live code conforms; the gate from stage 3, if there is one,
opens in live deployments. Keep the mock: it still serves frontend tests and
development, and it changes with every contract change.

## Upstream to BFF

This boundary has no rules of its own yet. Most of `contract-design` still
applies, because it is about decoding at a boundary: decode the upstream
response into closed types at the edge, keep upstream names and codes from
leaking past the BFF, and never pass an upstream shape straight into the
frontend contract. When an upstream adds a value to a set the contract closes,
the BFF's decode fails loudly; the fix is a contract change, not a free string.

## Where this usually goes wrong

- A contract copied from an upstream response leaks upstream names and carries
  fields no screen reads; stage 5 then turns into a rewrite.
- A mock built with type assertions instead of decoding hides every mismatch
  until live.
- A "temporary" optional field added during live work outlives its reason.
  Reopening the contract is cheaper in the end.
