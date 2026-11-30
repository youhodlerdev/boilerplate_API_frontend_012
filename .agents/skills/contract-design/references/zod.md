# contract-design in zod

zod 4 only (`import {z} from 'zod'`, v4 API). Rule numbers match `SKILL.md`.

Contents: 3. Closed values, strict outputs · 4. State as a tagged union ·
6. Nullable output, defaulted input · 7. Errors · 8. A question's "no" is a
variant · 9. Canonical inputs · 10. Entity ids and brands · 11. Paged list ·
12. Wire values · 13. Validation errors

## 3. Closed values, strict outputs

```ts
const PaymentMethod = z.enum(['card', 'bankTransfer', 'balance'])

// z.strictObject rejects unknown keys; z.object strips them — never use it for outputs
const PaymentDetails = z.strictObject({method: PaymentMethod, reference: PaymentReference})
```

## 4. State as a tagged union

```ts
const paymentCommon = {id: PaymentId, createdAt: Instant}

const PendingPayment = z.strictObject({_tag: z.literal('Pending'), ...paymentCommon})
const SettledPayment = z.strictObject({
  _tag: z.literal('Settled'),
  ...paymentCommon,
  settledAt: Instant,
  reference: PaymentReference,
  method: PaymentMethod,
})
const Payment = z.discriminatedUnion('_tag', [PendingPayment, SettledPayment])
type Payment = z.infer<typeof Payment>
```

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
// output: a lone independent field may be nullable; never .optional()
const Profile = z.strictObject({nickname: Nickname, avatarUrl: z.url().nullable()})

// input: .default() makes the key omittable on the wire, required after parse
const ListFilter = z.discriminatedUnion('_tag', [
  z.strictObject({_tag: z.literal('All')}),
  z.strictObject({_tag: z.literal('ByStatus'), status: PaymentStatus}),
])
const ListInput = z.strictObject({filter: ListFilter.default({_tag: 'All'})})
type ListInput = z.output<typeof ListInput> // {filter: ...} — no `?`
```

## 7. Errors

zod has no error class; an error is a strict object with a literal discriminant,
and a procedure declares its list.

```ts
const PaymentNotFound = z.strictObject({_tag: z.literal('PaymentNotFound')})
const PaymentAlreadySettled = z.strictObject({_tag: z.literal('PaymentAlreadySettled')})
const OutcomeUnknown = z.strictObject({_tag: z.literal('OutcomeUnknown')})

const cancelPaymentErrors = [PaymentNotFound, PaymentAlreadySettled, OutcomeUnknown] as const
```

The shared sets. No procedure declares them; the transport client decodes them
on every call.

```ts
const ChallengeId = z.string().min(1).max(256).brand<'ChallengeId'>()

const SessionError = z.discriminatedUnion('_tag', [
  z.strictObject({_tag: z.literal('Unauthenticated')}),
  z.strictObject({_tag: z.literal('Forbidden')}),
  z.strictObject({_tag: z.literal('StepUpRequired'), challengeId: ChallengeId}),
])
const TransportError = z.discriminatedUnion('_tag', [
  z.strictObject({_tag: z.literal('RateLimited'), retryAfterMs: z.int().positive()}),
  z.strictObject({_tag: z.literal('Unavailable')}),
])
// a defect: no detail on the wire; the BFF keeps the cause in its report
const Unexpected = z.strictObject({_tag: z.literal('Unexpected')})
```

## 8. A question's "no" is a variant

```ts
const ValidateCodeOutput = z.discriminatedUnion('_tag', [
  z.strictObject({_tag: z.literal('Valid')}),
  z.strictObject({_tag: z.literal('Invalid'), reason: z.enum(['not_found', 'inactive'])}),
])
```

## 9. Canonical inputs

```ts
// normalization happens in the schema, not the handler; money is section 12
const PromoCode = z.string().trim().toLowerCase().min(1).max(64).brand<'PromoCode'>()
```

## 10. Entity ids and brands

```ts
// one brand per entity type, even with no other uuid beside it
const PaymentId = z.uuid().brand<'PaymentId'>()
type PaymentId = z.infer<typeof PaymentId>

// every variant carries it, whether or not the screen shows it:
// `paymentCommon` in section 4

// construct by parsing — wire, form submit, fixture builder alike
const id = PaymentId.parse(raw)

// NO: raw as PaymentId
```

## 11. Paged list

```ts
const HistoryCursor = z.string().min(1).max(2048).brand<'HistoryCursor'>()

// `after` may be omitted on the wire; parsed type is HistoryCursor | null
const HistoryListInput = z.strictObject({after: HistoryCursor.nullable().default(null)})

const HistoryPage = z.strictObject({
  items: z.array(HistoryEntry),
  next: HistoryCursor.nullable(), // null: no more pages
})
```

A bounded list is `z.strictObject({items: z.array(Task)})`, with no cursor.

## 12. Wire values

The decimal type is bignumber.js here; use the project's. Every `encode` is
what the backend puts on the wire, so outputs are canonical by construction.

```ts
// money: lenient on decode, plain digits on encode. The format check comes
// first because bignumber.js throws on a malformed string, which would escape
// safeParse as an exception instead of an issue.
const Decimal = z.codec(
  z.string().max(64).regex(/^(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i),
  z.instanceof(BigNumber).refine(n => n.isFinite()),
  {decode: s => new BigNumber(s), encode: n => n.toFixed()},
)

// z.iso.datetime() accepts only `Z`, no offsets
const Instant = z.codec(z.iso.datetime(), z.date(), {
  decode: s => new Date(s),
  encode: d => d.toISOString(),
})
const CalendarDate = z.iso.date()

const unit = z.int().nonnegative()
const CalendarPeriod = z.strictObject({
  years: unit, months: unit, weeks: unit, days: unit, hours: unit, minutes: unit, seconds: unit,
})

const BigCounter = z.codec(z.string().regex(/^-?\d+$/), z.bigint(), {
  decode: s => BigInt(s),
  encode: n => n.toString(),
})

const LedgerEntry = z.strictObject({
  id: LedgerEntryId,
  amount: Decimal,
  currency: CurrencyCode,
  direction: z.enum(['credit', 'debit']),
  at: Instant,
})
```

The backend encodes with `z.encode(LedgerEntry, entry)`; `'1e-7'` decodes and
encodes back as `'0.0000001'`.

## 13. Validation errors

```ts
// one closed set for the project: the base codes plus the project's own
const FieldPath = z.array(z.union([z.string(), z.int().nonnegative()]))
const FieldIssue = z.union([
  z.strictObject({code: z.enum(['required', 'invalid', 'already_taken']), path: FieldPath}),
  // the bound in the field's own encoding (rule 12)
  z.strictObject({code: z.enum(['too_small', 'too_big']), path: FieldPath, limit: z.string()}),
])

// declared by each procedure whose input the user enters
const ValidationFailed = z.strictObject({
  _tag: z.literal('ValidationFailed'),
  issues: z.array(FieldIssue).nonempty(),
})
```

The frontend maps each code to copy with an exhaustive `switch` on `code`; a
new code fails the typecheck until it has copy.
