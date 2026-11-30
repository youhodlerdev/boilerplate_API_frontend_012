---
name: contract-design
description: "Designs and reviews the contract between a frontend and its backend-for-frontend: the input, output and error schemas of one procedure, in zod or Effect Schema. Minimal fields, closed unions, state as tagged variants, no optional fields, typed per-procedure errors, stable branded entity ids, one wire encoding per value. For prompts like \"design the contract for this screen\", \"review this schema\", \"optional field or variant\", \"error or variant\", \"does this need an id\", \"how does money cross the wire\". Not for runtime wiring, mocks or conformance tests."
metadata:
  ui-vault-group: shared
---

# Contract design

A **contract** is the input, output and error schemas of one **procedure** (one
callable query, mutation or subscription). Frontend and backend both import it;
it is the only description of the wire either side trusts.

Terms used below, one meaning each:

- **variant** — one member of a union.
- **discriminant** — the literal field naming the variant. One key per union
  (examples use `_tag`).
- **error** — a typed, declared failure of a procedure. Never a variant.
- **reader** — the code that consumes a field: a screen, a branch, a formatter.
- **brand** — a nominal type tag that makes two values of one primitive
  unassignable to each other.
- **entity** — one of many persistent things of a kind that the user can
  pick and address again (rule 10).

Library constructions for every rule: [references/zod.md](references/zod.md)
when the contract package uses zod, [references/effect.md](references/effect.md)
when it uses Effect Schema. Load the one that matches before writing a schema.
Examples below are decoded TypeScript types, so they hold for both; the
example names and the `_tag` key are conventions the project may replace.

The rules are requirements. Where one says it is a default, it names when to
depart. Any other departure is written where the procedure is declared, naming
the rule and the reason; an unwritten departure is a review finding.

## Design order

1. List the states the server can answer with, and every refusal the user can
   see. Loading is the client's own state and never crosses the wire; an empty
   list is `items: []`, not a variant.
2. Each answer that changes which fields exist becomes a variant, and each
   refusal an error (rules 4, 7, 8). States with the same fields stay one shape.
3. Each variant gets exactly the fields its reader renders, and every entity
   its id whether or not the screen shows it (rules 1, 2, 10).
4. Only then write the schemas.

A contract written from the upstream response instead of the screen fails
rules 1 and 2 by construction.

## Rules

### 1. Every field has a named reader

A field ships only if you can name the reader that uses it. "Might be useful",
"the upstream returns it", "for debugging" are not readers. Every shipped
field is a commitment to every reader that comes to depend on it, so ship the
minimum. An entity's id always has readers on the client, whatever the screen
shows (rule 10).

### 2. Nothing internal crosses the wire

Never in an output or an error payload:

- upstream service names, endpoints, table or column names;
- upstream error codes and raw upstream messages;
- user-facing copy — the frontend localizes from the discriminant;
- internal ids no reader uses (row ids, correlation ids, upstream account keys);
  an entity's own id is not one of them (rule 10);
- personal data in clear when the screen shows it masked (someone else's
  details, a stored card or account number) — mask it in the
  backend-for-frontend, one shared masking function per kind of data. What the
  screen shows in full, such as the viewer's own email in their settings,
  crosses in full.

Correlation and trace ids travel in transport headers, never in a body.

### 3. Every set of values is closed

- A field with a known set of values is a literal union, never a free string or
  number.
- Output schemas reject unknown keys wherever they decode. An extra key is a
  contract violation, not something to strip silently.
- The frontend matches every variant exhaustively; adding a variant must fail
  its typecheck.

### 4. State is a tagged union

When the fields of a value depend on its state, it is a tagged union with one
variant per state the procedure can return. Each variant carries exactly the
fields that exist in that state — no field is present in a state where it has
no value. Fields depend on state when a status field sits beside fields that
are meaningful only for some of its values, or when several fields are null
together.

A value the procedure returns in only one state is a plain object: no
discriminant, no single-variant union. A procedure that returns only pending
payments returns the `Pending` shape, not the whole `Payment` union. Do not add
variants for states the procedure never returns.

```ts
// NO — settledAt, reference are "optional" because they depend on status
type Payment = {
  status: 'PENDING' | 'SETTLED'
  id: PaymentId
  createdAt: Instant
  settledAt?: Instant
  reference?: PaymentReference
}

// YES — each state carries its own fields
type Payment =
  | {_tag: 'Pending'; id: PaymentId; createdAt: Instant; method: PaymentMethod}
  | {_tag: 'Settled'; id: PaymentId; createdAt: Instant; method: PaymentMethod
      settledAt: Instant; reference: PaymentReference}
```

A shape that depends on who is asking is state too: if two users see different
fields from one procedure, each sees a variant. When the difference is a role
with screens of its own (an operator's view), it is a separate procedure, not a
variant. By default a feature that is off for this user is a variant of the
query's output (`{_tag: 'Unavailable'}`), because the screen shows it as a
normal answer; a command sent while the feature is off still fails with an
error (rule 8).

### 5. No implicit state machines

An implicit state machine is two or more fields whose valid combinations are a
subset of their product. Forbidden:

- co-varying booleans: `pending: boolean; closed: boolean` (is `pending && closed`
  valid?);
- a flag plus a field that is meaningful only for one flag value:
  `valid: boolean; reason?: 'not_found' | 'inactive'`;
- several nullables that are null together:
  `attachedCode: string | null; attachedAt: Instant | null`;
- a field the reader can derive exactly from its neighbours: `isEmpty` beside
  `items`, `count` beside the list it counts. Derive it in the reader, or ship
  only the derived variant. Money is never derived on the frontend: a total
  that sums or rounds amounts is the backend's figure and ships (rule 12).

Replace each with rule 4's union. A boolean is allowed only for a single fact
independent of every other field. Even then prefer a named literal:
`transfer: 'instant' | 'standard'`, not `isInstant: boolean`.

### 6. No optional fields

**Outputs:** no optional keys, no `undefined`. Absence that needs a reason is a
variant (rule 4). `T | null` is allowed only for a lone field that no other
field depends on and whose absence needs no explanation — e.g. `avatarUrl: Url | null`. If a reader
would ask "why is it null?", it is a variant with a reason.

**Inputs:** a key may be omitted on the wire only when a decode default fills
it, so the decoded type has no `?`. A filter becomes a defaulted union, so
"no filter" has a name the handler matches on:

```ts
// NO
type ListInput = {status?: 'pending' | 'settled'}

// YES — wire may omit `filter`; decoded type is always explicit
type ListInput = {filter: {_tag: 'All'} | {_tag: 'ByStatus'; status: 'pending' | 'settled'}}
// decode default: {_tag: 'All'}
```

`T | null` with a `null` default is for a value whose absence has exactly one
meaning by definition: a cursor's `null` is the first page (rule 11).

A boolean input option follows the same rule: `includeArchived?: boolean`
becomes `archived: 'included' | 'excluded'` with a decode default.

### 7. Errors are typed and declared per procedure

- Each procedure declares the exact list of errors it can fail with. An empty
  list is a declaration, not an omission. The handler cannot fail with an
  undeclared error.
- The discriminant is the meaning. The payload carries only what the caller
  acts on (`retryAfterMs`, the limit that was exceeded); usually it is empty.
- The transport status is derived from the error's discriminant, never chosen
  at the throw site. The status tells the caller what to do; the discriminant
  tells it what happened.
- Session demands (unauthenticated, forbidden, step-up), transport failures
  (network, timeout, rate limit) and defects are separate, shared sets — never
  declared per procedure, and never mixed into one global union with the
  procedures' own errors.
- Every mutation declares the outcome-unknown error. The BFF returns it when
  its own upstream call was sent and the reply was lost; the frontend's
  transport client produces the same class when the BFF's reply is lost. A
  failure before the request is sent is a transport failure. The caller checks
  state; it never resends blindly. Queries never declare it: a lost read is
  transport.

What each class of ending means, which channel carries it and how it is shown,
retried and reported is the `failure-classification` skill.

### 8. Variant or error

The test sorts a query's results: **would the caller's screen show this as a
normal result of asking?** A command's refusal is always an error, whatever its
screen shows.

- Yes → output variant. A query's answer, including "no": `validateCode` returns
  `{_tag: 'Valid'} | {_tag: 'Invalid'; reason: 'not_found' | 'inactive'}`.
- No, the request could not be carried out → error. A command's refusal:
  `cancelPayment` fails with `PaymentAlreadySettled`.

"Not found" follows the test: a lookup the user typed (`findByCode`) returns a
`NotFound` variant; a fetch by an id the frontend got from a previous response
fails with a `NotFound` error, because the frontend's own data is stale.

### 9. Inputs are commands

- An input names the action and its arguments. It is never a partial output
  (`Partial<Payment>`), never "the whole object back with edits".
- Values arrive in canonical form: decimals as strings, enumerations as
  literals, and each value in the form its schema defines (a trimmed,
  lowercased promo code; a lowercased UUID). A case-sensitive value (a cursor,
  a token, an external reference) is never case-folded. Normalization happens
  on decode, not in the handler.
- Once the contract format carries them, the contract declares the
  procedure's access level and, for a mutation, whether it takes an
  idempotency key.
- Default: a mutation returns the new state of what it changed, so the caller
  updates its cache without a refetch. Depart from it when that state is
  costly to build or not the caller's to see, and say so where the procedure
  is declared.

### 10. Every entity carries a stable, branded id

An **entity** is one of many persistent things of a kind that the user can
pick and address again: a payment, a card, a notification, a saved beneficiary.
A singleton the session already identifies (the viewer's own profile, their
settings) is not an entity and needs no id; neither is a value object such as
a money amount.

- Its id is in every variant and every response that contains it (list item,
  detail, mutation result, pushed event), even when the design shows none. The
  client reads it for cache merging, list keys, follow-up calls and matching
  pushed events.
- **Stable:** one id per entity across procedures, states and sessions (`Pending`
  and `Settled` are one payment). Never an index, never derived from a field
  that can change, never minted per response. If the upstream has none, the
  backend derives one from fields that never change; failing that, record an
  upstream gap rather than invent one.
- **Opaque and branded per entity type** (`PaymentId`, `CardId`), even
  with no other id beside it. The frontend compares ids and passes them back;
  it never parses, builds or sorts by one.
- The server assigns it, and a creating mutation returns it (rule 9). An
  idempotency key is not an id.
- A list of non-entities (fee tiers, chart points, a row per currency) needs no
  id, but its rows need a key that is unique and never changes: a field or a
  named set of fields (`tier`; `currency` and `country`), named where the
  procedure is declared. Never the index.

Other values are branded when two of the same primitive could be swapped in
one struct or call and still typecheck:

- **Brand:** currency and country codes (`CurrencyCode`, `CountryCode`),
  external references (an account number, a payment reference), promo and share
  codes, cursors (rule 11). External addresses are branded per addressing
  scheme (`Iban` apart from `CardId`; one network family's address apart from
  another's), so a value from one scheme never typechecks as another's.
- **Do not brand:** amounts and prices (they share one decimal type; no
  per-meaning or per-sign brands), literal unions (already closed), free text,
  timestamps.
- One brand per meaning; never a brand nested inside another.

A branded value is created only by decoding: the wire, a form's submit step, or
a fixture builder that decodes. Never by a type assertion (`as PaymentId`) —
in mocks and tests included.

### 11. A list is whole unless its screen pages

- A list whose size product rules bound (a plan's tiers, a user's accounts,
  today's tasks, a fixed catalog) is returned whole, even when it fills more
  than one screen: `items: Task[]`. No cursor, no page size, no count.
- A list paginates only when its screen loads more as the user goes (infinite
  scroll, "load more") over a set that keeps growing (history, transactions).
- Paging uses a cursor, never an offset: an offset skips or repeats items when
  the set changes between pages. The cursor is opaque and branded per list;
  the frontend passes it back and never builds or reads it.

```ts
// input — `after` omitted on the wire means the first page
type HistoryListInput = {after: HistoryCursor | null} // decode default: null
// output — `next: null` is the end, so no `hasMore` beside it (rule 5)
type HistoryPage = {items: HistoryEntry[]; next: HistoryCursor | null}
```

- Page size is the backend's choice. A `limit` input needs a reader that varies
  it; a `totalCount` output needs a screen that shows the number (rule 1).
- A cursor the backend no longer accepts is a declared error: the frontend's
  own data is stale (rule 8).
- Filters and sort are only those the screen offers, as closed literals in the
  screen's terms, not the upstream's (`'newest' | 'oldest'`, not
  `'STATE_THEN_DISPLAY_ORDER'`). The order of `items` is part of the contract:
  name it where the procedure is declared.

### 12. Each kind of wire value has one encoding

The wire type is what JSON carries; the decoded type is what code reads. The
schema converts between them, and each kind of value has one shared primitive
that every contract uses.

| Value | Wire | Decoded |
|---|---|---|
| Money: an amount, a price or a rate the user reads or acts on | decimal string | the project's decimal type |
| Instant | ISO 8601 in UTC, ending `Z` | the project's date type |
| Calendar date | `YYYY-MM-DD` | string |
| Elapsed time | integer, unit in the name (`retryAfterMs`) | number |
| Calendar period | `{years, months, weeks, days, hours, minutes, seconds}`, every key present | the same |
| Integer above 2^53 that takes arithmetic | digit string | `bigint` |

**Money**

- Never a JS number. A series that is only drawn (chart points) may be
  numbers; a value the user reads as an amount or acts on is a decimal string.
- Inputs decode leniently: anything the decimal library parses as finite,
  behind a format check. Outputs encode canonically: plain digits, no exponent.
- The backend rounds, to the currency's precision. Precision per currency is
  data the contract carries, not a constant in the frontend.
- An amount travels with its unit: `{amount: Decimal; currency: CurrencyCode}`,
  never a bare amount with its currency somewhere else in the struct.
- Amounts are non-negative, and the way money moved is a literal:
  `direction: 'credit' | 'debit'`, unless the variant already fixes it (a
  `Refund` is always a credit). Only a value that really is signed (a
  price change) is a signed decimal, and its name says so.
- A total, fee or net the screen shows is the backend's figure and ships with
  the lines it covers; the frontend never sums or rounds money.
- The frontend never sends back money it computed. It sends what identifies
  the backend's figure (a fee preview id), and the backend derives the amount again.
- Rates and percentages name their unit: `aprRatio: '0.05'` or `feeBps: 50`,
  never `apr`, which reads as 5 or as 0.05.

**Time**

- An instant is encoded as `toISOString()` prints it. Never epoch numbers:
  seconds and milliseconds both typecheck.
- An instant, a calendar date and a duration are three types. A boundary such
  as "the next billing day" crosses as the instant it falls on; the frontend
  never computes a day boundary in a zone it has to guess.
- Elapsed time (a timeout, a retry delay, a countdown's remainder) is an
  integer with its unit in the name. A calendar period ("1 month" is no fixed
  number of milliseconds) is the period struct with every key present, so it
  has no optional keys (rule 6); date-fns takes it as a `Duration`.
- Ranges are half-open: `[from, to)`.

**Other values**

- An integer above 2^53 that takes arithmetic crosses as a digit string and
  decodes to `bigint`. An id that happens to be numeric is a branded string
  (rule 10): nothing adds ids. Money never crosses in minor units (cents);
  the BFF converts it to a decimal at the currency's precision.
- A value whose companion fields depend on its kind is a variant that carries
  them, never a string with separate optional fields. A payout destination in a
  command's input:
  `{_tag: 'BankAccount'; iban: Iban; remittanceInfo: RemittanceInfo | null} | {_tag: 'Card'; cardId: CardId}`.

**Decoding**

The frontend decodes responses, and decoding is also what turns wire strings
into decimals, dates and bigints. A hot path (a socket stream) may skip
decoding; it is then typed as the wire type, not the decoded one, and the skip
is named where the procedure is declared.

### 13. A validation error reads the same from either side

- The procedure's input schema is also the form's validator. The frontend
  validates with it; the backend rejects with one shared, declared validation
  error built from the same schema's issues.
- It is declared by each procedure whose input the user enters (a form, a
  typed code, an amount). A procedure whose input holds only values the client
  got from the server (ids, cursors) declares none: such input that fails to
  decode is a defect, and a well-formed id the server no longer knows is a
  declared `NotFound` (rule 8).
- Each rejected field carries its path as the schema names it, a code and any
  bound its text needs. The codes are one closed set for the whole project:
  the base `required`, `too_small`, `too_big`, `invalid`, plus the codes the
  project adds to that set (`already_taken`). A field the server rejects then
  shows the same message, on the same field, as if the form had caught it: the
  user cannot tell which side said no.
- The text comes from the code, on the frontend. A message string on the wire
  is a second source of copy (rule 2).
- A check only the backend can make (a taken username, an insufficient balance)
  uses the same shape and a code from the same set, so the form shows it like
  its own. A new code is added to the set, with its copy, never sent as free
  text.

## Not covered yet

These need their own rules; until then, decide each case in review.

- Clients older than the BFF: a tab left open over a deploy, an installed app.
  Strict outputs and closed unions assume both sides deploy together.
- A real-time protocol for subscriptions: ordering, snapshot and deltas,
  resync after a reconnect, one stale id in a multi-id subscription, and
  scenarios for a sequence of events.
- Clock skew between the server and the user's device, for countdowns.

## Review checklist

Run it on every new or changed contract. Each "no" is a finding.

- [ ] Every output field has a named reader; entity ids count (1).
- [ ] No upstream names, codes or messages, copy, unused ids, or personal data
      in clear where the screen shows it masked (2).
- [ ] Known value sets are literal unions; outputs reject unknown keys (3).
- [ ] Values whose fields depend on their state, and viewer-dependent shapes,
      are unions of the states this procedure returns, each variant carrying
      only its own fields; single-state values are plain objects (4).
- [ ] No co-varying booleans, flag-plus-optional, co-null nullables or
      exactly derivable fields; money totals ship from the backend (5).
- [ ] No optional output key; `null` only on a lone independent field;
      omittable input keys have decode defaults (6).
- [ ] Errors declared per procedure, payloads actionable only, status from the
      discriminant, outcome-unknown on every mutation and no query, shared sets
      kept apart (7).
- [ ] A query's "no" is a variant by the rule-8 test; a command's refusal is an
      error (8).
- [ ] Inputs are canonical commands; mutations return the new state or say
      why not (9).
- [ ] Every entity (not singletons or value objects) has a stable, opaque id
      branded per type in every response;
      creates return it; non-entity rows name a key; no `as` to a brand (10).
- [ ] Bounded lists are whole; paged lists use `next: Cursor | null`, no
      offset, and no limit, count, filter or sort without a reader (11).
- [ ] Money is a canonical decimal string beside its unit, non-negative, with
      a direction literal unless the variant fixes it; instants are UTC ISO; durations name their unit or are full
      periods; big integers are digit strings; kind-dependent values are
      variants (12).
- [ ] Validation errors carry input-schema paths and project codes, never
      text (13).
- [ ] Every departure names its rule and reason where the procedure is
      declared.
