# contract-design in Effect Schema

Effect v4 (`import {Effect, Schema, SchemaTransformation} from 'effect'`). Rule numbers match
`SKILL.md`.

Contents: 3. Closed values, strict outputs · 4. State as a tagged union ·
6. Nullable output, defaulted input · 7. Errors · 8. A question's "no" is a
variant · 9. Canonical inputs · 10. Entity ids and brands · 11. Paged list ·
12. Wire values · 13. Validation errors

## 3. Closed values, strict outputs

```ts
const PaymentMethod = Schema.Literals(['card', 'bankTransfer', 'balance'])
```

Effect strips unknown keys by default. Outputs must reject them: decode with
`{onExcessProperty: 'error'}`, or build output structs with the repository's
strict-struct helper so the schema carries the check itself. Plain
`Schema.Struct` and `Schema.TaggedStruct` do not reject extra keys on their own.

```ts
const decodeOutput = Schema.decodeUnknownSync(Payment, {onExcessProperty: 'error'})
```

## 4. State as a tagged union

```ts
const paymentCommon = {id: PaymentId, createdAt: Instant}

const Payment = Schema.Union([
  Schema.TaggedStruct('Pending', paymentCommon),
  Schema.TaggedStruct('Settled', {
    ...paymentCommon,
    settledAt: Instant,
    reference: PaymentReference,
    method: PaymentMethod,
  }),
])
type Payment = typeof Payment.Type
```

`Schema.TaggedUnion({Pending: {...}, Settled: {...}})` builds the same union from a
record of field sets.

Exhaustive match in the frontend — a new variant fails the typecheck:

```ts
const label = (o: Payment): string => {
  switch (o._tag) {
    case 'Pending': return 'pending'
    case 'Settled': return o.method
    default: return o satisfies never
  }
}
```

## 6. Nullable output, defaulted input

```ts
// output: a lone independent field may be NullOr; never Schema.optional
const Profile = Schema.Struct({nickname: Nickname, avatarUrl: Schema.NullOr(Url)})

// input: withDecodingDefaultKey makes the key omittable on the wire,
// required in the decoded type. The default is an *encoded* value.
const ListFilter = Schema.Union([
  Schema.TaggedStruct('All', {}),
  Schema.TaggedStruct('ByStatus', {status: PaymentStatus}),
])
const ListInput = Schema.Struct({
  filter: ListFilter.pipe(Schema.withDecodingDefaultKey(Effect.succeed({_tag: 'All' as const}))),
})
type ListInput = typeof ListInput.Type // {filter: ...} — no `?`
```

## 7. Errors

```ts
// the tag is the meaning; the payload holds only what the caller acts on
export class PaymentNotFound extends Schema.TaggedError<PaymentNotFound>()(
  'PaymentNotFound',
  {},
) {}

```

The procedure lists its errors; the handler's error channel is sealed to that
list.

The shared sets. No procedure declares them; the transport client decodes them
on every call.

```ts
const ChallengeId = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)).pipe(
  Schema.brand('ChallengeId'),
)

export class Unauthenticated extends Schema.TaggedError<Unauthenticated>()('Unauthenticated', {}) {}
export class Forbidden extends Schema.TaggedError<Forbidden>()('Forbidden', {}) {}
export class StepUpRequired extends Schema.TaggedError<StepUpRequired>()('StepUpRequired', {
  challengeId: ChallengeId,
}) {}
export const SessionError = Schema.Union([Unauthenticated, Forbidden, StepUpRequired])

export class RateLimited extends Schema.TaggedError<RateLimited>()('RateLimited', {
  retryAfterMs: Schema.Int.check(Schema.isGreaterThan(0)),
}) {}
export class Unavailable extends Schema.TaggedError<Unavailable>()('Unavailable', {}) {}
export const TransportError = Schema.Union([RateLimited, Unavailable])

// a defect: no detail on the wire; the BFF keeps the cause in its report
export class Unexpected extends Schema.TaggedError<Unexpected>()('Unexpected', {}) {}
```

## 8. A question's "no" is a variant

```ts
const ValidateCodeOutput = Schema.Union([
  Schema.TaggedStruct('Valid', {}),
  Schema.TaggedStruct('Invalid', {reason: Schema.Literals(['not_found', 'inactive'])}),
])
```

## 9. Canonical inputs

```ts
// normalization happens in the schema, not the handler; money is section 12
const PromoCode = Schema.String.pipe(
  Schema.decode(SchemaTransformation.toLowerCase()),
  Schema.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  Schema.brand('PromoCode'),
)
```

## 10. Entity ids and brands

```ts
// one brand per entity type, even with no other uuid beside it
const PaymentId = Uuid.pipe(Schema.brand('PaymentId'))
type PaymentId = typeof PaymentId.Type

// every variant carries it, whether or not the screen shows it:
// `paymentCommon` in section 4

// construct by decoding — wire, form submit, fixture builder alike
const id = Schema.decodeUnknownSync(PaymentId)(raw)

// NO: raw as PaymentId
```

A brand composes with any refined base (`Uuid`, an IBAN pattern, a
code pattern): refine first, brand last.

## 11. Paged list

```ts
const HistoryCursor = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2048)).pipe(
  Schema.brand('HistoryCursor'),
)

// `after` may be omitted on the wire; decoded type is HistoryCursor | null
const HistoryListInput = Schema.Struct({
  after: Schema.NullOr(HistoryCursor).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
})

const HistoryPage = Schema.Struct({
  items: Schema.Array(HistoryEntry),
  next: Schema.NullOr(HistoryCursor), // null: no more pages
})
```

A bounded list is `Schema.Struct({items: Schema.Array(Task)})`, with no cursor.

## 12. Wire values

The decimal type is bignumber.js here; use the project's. Every `encode` is
what the backend puts on the wire, so outputs are canonical by construction.

```ts
// money: lenient on decode, plain digits on encode. The format check comes
// first because bignumber.js throws on a malformed string.
const Decimal = Schema.String.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i),
).pipe(
  Schema.decodeTo(
    Schema.instanceOf(BigNumber).check(Schema.makeFilter((n: BigNumber) => n.isFinite())),
    SchemaTransformation.transform({decode: s => new BigNumber(s), encode: n => n.toFixed()}),
  ),
)

const Instant = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/),
).pipe(
  Schema.decodeTo(
    Schema.Date,
    SchemaTransformation.transform({decode: s => new Date(s), encode: d => d.toISOString()}),
  ),
)
const CalendarDate = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/))

const unit = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const CalendarPeriod = Schema.Struct({
  years: unit, months: unit, weeks: unit, days: unit, hours: unit, minutes: unit, seconds: unit,
})

// a digit string, decoded to bigint
const BigCounter = Schema.BigIntFromString

const LedgerEntry = Schema.Struct({
  id: LedgerEntryId,
  amount: Decimal,
  currency: CurrencyCode,
  direction: Schema.Literals(['credit', 'debit']),
  at: Instant,
})
```

A backend that works in `DateTime.Utc` uses `Schema.DateTimeUtcFromString`
instead of the `Date` codec. The backend encodes with
`Schema.encodeSync(LedgerEntry)`; `'1e-7'` decodes and encodes back as
`'0.0000001'`.

## 13. Validation errors

```ts
// one closed set for the project: the base codes plus the project's own
const FieldPath = Schema.Array(
  Schema.Union([Schema.String, Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))]),
)
const FieldIssue = Schema.Union([
  Schema.Struct({code: Schema.Literals(['required', 'invalid', 'already_taken']), path: FieldPath}),
  // the bound in the field's own encoding (rule 12)
  Schema.Struct({code: Schema.Literals(['too_small', 'too_big']), path: FieldPath, limit: Schema.String}),
])

// declared by each procedure whose input the user enters
export class ValidationFailed extends Schema.TaggedError<ValidationFailed>()('ValidationFailed', {
  issues: Schema.NonEmptyArray(FieldIssue),
}) {}
```

Decode it with `{onExcessProperty: 'error'}` (section 3), so an issue carrying a
`message` fails. The frontend maps each code to copy with an exhaustive
`switch` on `code`; a new code fails the typecheck until it has copy.
