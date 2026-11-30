import type * as Frond from "@frondruntime/core";

// Provider boundary for exception reports. Everything PostHog-specific lives here: the client and
// the mapping of a report onto `$exception` properties.

/** One exception capture: the native error with its stack and causes, plus grouping properties. */
export type ExceptionCapture = {
  readonly error: Error;
  readonly properties: Readonly<Record<string, string | undefined>>;
};

/**
 * The PostHog client. The project has no PostHog settings yet, so the client is unconfigured and a
 * capture admits nothing and resolves. Once a project key and host exist, `capture` becomes the
 * SDK's `captureException(error, properties)`; callers stay unchanged.
 */
export const postHog = {
  configured: false,
  capture: (_capture: ExceptionCapture): Promise<void> => Promise.resolve(),
};

/**
 * PostHog properties for a report: where it was caught, Frond's stable fingerprint for grouping,
 * and Frond's classification tags. Never the error's own fields: a Frond action failure carries
 * the action input, which can hold personal data.
 */
export function exceptionProperties(report: Frond.Diagnostics.FrondErrorReport, source: string) {
  const kind = report.tags["frond.kind"];
  return {
    source,
    // An unexpected failure groups by its stack; a classified one by Frond's fingerprint.
    ...(kind === "unexpected" ? {} : { $exception_fingerprint: report.fingerprint.join(":") }),
    "frond.kind": kind,
    "frond.retryable": report.tags["frond.retryable"],
    "frond.cause_type": report.tags["frond.cause_type"],
    "frond.failing_node": report.tags["frond.failing_node"],
    "frond.requester": report.tags["frond.requester"],
    "frond.operation": report.tags["frond.operation"],
  };
}
