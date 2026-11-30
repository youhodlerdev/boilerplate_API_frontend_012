import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { observer } from "mobx-react-lite";
import { useEffect, type ReactNode } from "react";
import { ignoreGraphFailure, installGlobalErrorReporting, runtimeReportSink } from "../reporting";
import { SessionNode } from "./session";

// Composition root: the one runtime for this page, created outside React.

// Reporting starts before the graph, so a defect while the runtime is built or started is seen too.
const uninstallErrorReporting = installGlobalErrorReporting();

// Development turns on Frond's checks: frozen committed results, dependency re-checks on re-plan
// and `useNode` outside an `observer` failing loudly. Production keeps no event history.
const development = import.meta.env.DEV;
export const runtime = Frond.createRuntime({
  development,
  eventBufferSize: development ? 512 : 0,
  sinks: [runtimeReportSink],
});

// Under the Vite dev server, the runtime streams its events to the local devtools hub
// (`npm run frond:hub`) when one is listening; attaching never throws and retries quietly. Values
// stay at the default "shape" ceiling so session tokens and balances never cross the socket. Built
// bundles, development ones included, have no `import.meta.hot`, so they carry no devtools client:
// the BFF's CSP would refuse the socket anyway.
let detachDevtools: (() => void) | undefined;
let devtoolsDisposed = false;
if (development && import.meta.hot) {
  void import("@frondruntime/devtools").then(({ attachDevtools }) => {
    if (!devtoolsDisposed) detachDevtools = attachDevtools({ runtime, name: "molipagos-wallet" });
  });
}

/** Starts the runtime, keeps session events live and reads the session before the first render. */
export async function startRuntime() {
  await runtime.submit({ _tag: "RuntimeStart" });
  const session = runtime.client.node(SessionNode, Frond.Args.none);
  // The session listens for sign-outs elsewhere for the whole page lifetime, not only while shown.
  await session.acquireLiveLease("manual", "composition-root");
  // A boot failure still renders: the root boundary shows it with Try again.
  await session.ensureReady().catch(ignoreGraphFailure);
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    devtoolsDisposed = true;
    detachDevtools?.();
    uninstallErrorReporting();
    void runtime.submit({ _tag: "RuntimeStop", reason: "module replaced" }).catch(ignoreGraphFailure);
  });
}

/**
 * Bridge: when the signed-in identity changes, evict everything that depends on the session so
 * the next customer never sees cached data, then acknowledge that generation. Screens wait for
 * `SessionNode.settled` before reading wallet data.
 */
const SessionBoundary = observer(function SessionBoundary(): null {
  const read = FrondReact.useNodeRead(SessionNode, Frond.Args.none);
  const controls = FrondReact.useNodeControls(SessionNode, Frond.Args.none);
  const generation = read._tag === "Ready" && !read.node.settled ? read.result.generation : undefined;
  useEffect(() => {
    if (generation === undefined || read._tag !== "Ready") return;
    const session = read.node;
    void controls.evict("dependents", "session changed")
      .then(() => session.actions.acknowledgeCleared(generation))
      .catch(ignoreGraphFailure);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation]);
  return null;
});

export function DataRoot({ children }: { children: ReactNode }) {
  return (
    <FrondReact.FrondProvider runtime={runtime}>
      <SessionBoundary />
      {children}
    </FrondReact.FrondProvider>
  );
}
