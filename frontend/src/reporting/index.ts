import * as Frond from "@frondruntime/core";
import { Cause } from "effect";
import { RequestError } from "../api";
import { exceptionProperties, postHog } from "./posthog";

// Exception reporting for the wallet. Only defects open a report (failure-classification rule 6):
// refusals, session demands, transport failures and cancellations are expected endings that the
// screens already handle. Each defect is reported once, at the boundary that owns it.

/** Where a defect was caught. */
export type ReportSource =
  | "frond.runtime"
  | "react.boundary"
  | "react.root"
  | "window.error"
  | "window.unhandledrejection"
  | "ui.action";

/** A node status that is simply not Ready yet; `Invalid` (a broken graph) is not one. */
const notReadyYet = (status: unknown) =>
  !!status && typeof status === "object" && !(status instanceof Error) &&
  ["Unwired", "Wired"].includes((status as { _tag?: unknown })._tag as string);

/**
 * Whether a failure is an expected ending rather than a defect: an API answer (a refusal, a session
 * demand, a transport failure; an undecodable response stays a defect), an eviction (a sign-in
 * change, a module replaced, the runtime stopping), an aborted call, or a refresh of a node not
 * read yet. Screens refresh the nodes a change affects whether or not they have read them; such a
 * refresh refreshes nothing, and the first read fetches current data anyway.
 */
export function isExpectedFailure(error: unknown): boolean {
  let current = error;
  for (let depth = 0; depth < 12 && current && typeof current === "object"; depth++) {
    if (current instanceof RequestError) return current.code !== "invalid_upstream_response";
    if (current instanceof Frond.Graph.NodeEvicted) return true;
    if (current instanceof Frond.Graph.RefreshFailed && notReadyYet(current.cause)) return true;
    // An Effect Cause is expected when each of its reasons is: an interruption, or a failure or
    // defect whose error is itself expected.
    if (Cause.isCause(current)) {
      return current.reasons.every((reason) => Cause.isInterruptReason(reason) ||
        isExpectedFailure(Cause.isFailReason(reason) ? reason.error : reason.defect));
    }
    if ((current as { name?: unknown }).name === "AbortError") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Reports a defect; expected failures are dropped. Delivery is best effort and never throws. The
 * console shows the defect in development and wherever PostHog is not configured, so a production
 * defect is never silent: the React root and window handlers replace the browser's own logging.
 */
export function reportDefect(
  error: unknown,
  source: ReportSource,
  report: Frond.Diagnostics.FrondErrorReport = Frond.Diagnostics.createErrorReport(error),
): void {
  if (isExpectedFailure(error)) return;
  if (import.meta.env.DEV || !postHog.configured) console.error(`[${source}]`, error);
  // A capture that fails is dropped here: reporting it would only report the reporter.
  void postHog.capture({ error: report.error, properties: exceptionProperties(report, source) })
    .catch(() => undefined);
}

/** The runtime sink: Frond reports each failure once, at the node that failed. */
export const runtimeReportSink = Frond.Diagnostics.createRuntimeReportSink({
  name: "posthog",
  handleReport: ({ report }) => reportDefect(report.error, "frond.runtime", report),
});

/** Reports uncaught errors and unhandled rejections until the returned function is called. */
export function installGlobalErrorReporting(): () => void {
  const onError = (event: ErrorEvent) => reportDefect(event.error ?? new Error(event.message), "window.error");
  const onRejection = (event: PromiseRejectionEvent) => reportDefect(event.reason, "window.unhandledrejection");
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}

const graphFailures = [
  Frond.Graph.AcquireFailed, Frond.Graph.ActionFailed, Frond.Graph.RefreshFailed, Frond.Graph.UpdateNodeArgsFailed,
  Frond.Graph.DependencyFailed, Frond.Graph.DependencyFailures, Frond.Graph.DependencyRefreshFailed,
  Frond.Graph.DependencyResultExpired, Frond.Graph.ResultExpired, Frond.Graph.NodeEvicted,
];

/**
 * `.catch` for a voided graph call whose failure the screen already shows, through the node's read
 * error or `operationFailure`: a Retry, a Refresh, a live tick. A graph failure settles quietly,
 * since the graph records it and the runtime sink reports it if it is a defect. Anything else is a
 * defect of the calling code and is reported here instead of disappearing.
 */
export function ignoreGraphFailure(error: unknown): void {
  if (graphFailures.some((failure) => error instanceof failure) || isExpectedFailure(error)) return;
  reportDefect(error, "ui.action");
}
