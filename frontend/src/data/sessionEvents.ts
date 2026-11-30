// Leaf module: browser session events. Owned by SessionNode only.
// Exposes the two cross-context signals a session reacts to: a request elsewhere in this tab
// that found the session gone (api() dispatches "session-lost" on a 401), and a sign-out in
// another tab (BroadcastChannel). Fail-safe: without BroadcastChannel only same-tab loss is seen.

const channelName = "projectspodone-session";

/** Calls `onLost` until the returned function is called. */
export function listenSessionEvents(onLost: () => void): () => void {
  window.addEventListener("session-lost", onLost);
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(channelName) : null;
  if (channel) channel.onmessage = onLost;
  return () => {
    window.removeEventListener("session-lost", onLost);
    channel?.close();
  };
}

/** Tells other tabs this browser signed out. */
export function announceSignOut() {
  if (typeof BroadcastChannel !== "function") return;
  const channel = new BroadcastChannel(channelName);
  channel.postMessage("logout");
  channel.close();
}

export function listenAgreementRefresh(refresh: () => void, scope: "wallet" | "cvu") {
  if (typeof window === "undefined") return () => undefined;
  const event = `agreements:${scope}`;
  window.addEventListener(event, refresh);
  window.addEventListener("focus", refresh);
  return () => {
    window.removeEventListener(event, refresh);
    window.removeEventListener("focus", refresh);
  };
}
