import * as FrondReact from "@frondruntime/react";
import { LoaderCircle } from "lucide-react";
import { Component, Suspense, type ErrorInfo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { errorText, RequestError } from "../api";
import { reportDefect } from "../reporting";
import { Callout, CalloutAction } from "../ui/callout";

/** Frond wraps driver and action failures; screens show the API error that caused them. */
export function sourceError(error: unknown): unknown {
  let current = error;
  for (let depth = 0; depth < 8 && current && typeof current === "object"; depth++) {
    if (current instanceof RequestError) return current;
    const cause = (current as { cause?: unknown }).cause;
    if (!cause) break;
    current = cause;
  }
  return current ?? error;
}

/** The translated message for a failed read or action. */
export const failureText = (error: unknown) => errorText(sourceError(error));

export function Loading({ label = "Loading data…" }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={22} />
      {t(label)}
    </div>
  );
}

export function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useTranslation();
  return (
    <Callout>
      <span>{t(failureText(error))}</span>
      <CalloutAction onClick={retry}>{t("Try again")}</CalloutAction>
    </Callout>
  );
}

type FallbackProps = { error: unknown; retry: () => void };

class ErrorBoundary extends Component<
  { children: ReactNode; fallback: (props: FallbackProps) => ReactNode },
  { error: unknown; failed: boolean }
> {
  state = { error: undefined as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    // A read failure is already a runtime event, reported by the runtime sink; anything else is a
    // rendering defect owned by this boundary.
    if (FrondReact.isRecoverableNodeError(error)) return;
    if (import.meta.env.DEV) console.error(info.componentStack);
    reportDefect(error, "react.boundary", FrondReact.getErrorReport(error).diagnostic);
  }

  retry = () => {
    const recovery = FrondReact.getErrorRecovery(this.state.error);
    const reset = () => this.setState({ error: undefined, failed: false });
    if (recovery) void recovery.retry().finally(reset);
    else reset();
  };

  render() {
    return this.state.failed ? this.props.fallback({ error: this.state.error, retry: this.retry }) : this.props.children;
  }
}

/**
 * Suspense plus an error boundary for one region: children read nodes with `useNode`, the region
 * shows `fallback` while they load and an error with Try again when a read fails.
 */
export function DataBoundary({ children, fallback = <Loading />, failure }: {
  children: ReactNode;
  fallback?: ReactNode;
  failure?: (props: FallbackProps) => ReactNode;
}) {
  return (
    <ErrorBoundary fallback={failure ?? ((props) => <Failure {...props} />)}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </ErrorBoundary>
  );
}
