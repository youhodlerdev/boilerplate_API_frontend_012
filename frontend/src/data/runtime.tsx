import * as Frond from "@frondruntime/core";
import * as FrondReact from "@frondruntime/react";
import { observer } from "mobx-react-lite";
import { useEffect, type ReactNode } from "react";
import { SessionNode } from "./session";

// Composition root: the one runtime for this page, created outside React.

export const runtime = Frond.createRuntime();

/** Starts the runtime, keeps session events live and reads the session before the first render. */
export async function startRuntime() {
  await runtime.submit({ _tag: "RuntimeStart" });
  const session = runtime.client.node(SessionNode, Frond.Args.none);
  // The session listens for sign-outs elsewhere for the whole page lifetime, not only while shown.
  await session.acquireLiveLease("manual", "composition-root");
  // A boot failure still renders: the root boundary shows it with Try again.
  await session.ensureReady().catch(() => undefined);
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    void runtime.submit({ _tag: "RuntimeStop", reason: "module replaced" }).catch(() => undefined);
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
      .catch(() => undefined);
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
