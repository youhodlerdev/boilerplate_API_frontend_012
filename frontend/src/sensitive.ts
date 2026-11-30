import { Redacted } from "effect";

/**
 * A secret the customer typed or the BFF issued: a password, an authenticator key. Forms seal it
 * before it enters the graph, so it prints as "<redacted>" wherever a node's input or result is
 * logged, serialized, shown in devtools or carried by an action failure into an error report.
 * Its value is read with `unseal` only where it is sent to the BFF or shown to the customer;
 * tests/unit/sensitive.test.ts keeps that list.
 */
export type Sensitive<T = string> = Redacted.Redacted<T>;

export const seal = <T>(value: T): Sensitive<T> => Redacted.make(value);

export const unseal = <T>(value: Sensitive<T>): T => Redacted.value(value);
