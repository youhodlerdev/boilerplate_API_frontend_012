import { z } from "zod";

// Browser setup that must run before anything else: runtime APIs the build does not supply (Vite
// lowers syntax for its target, never runtime APIs) and library settings the CSP requires.

// zod 4 probes `new Function("")` to decide whether to compile parsers; the BFF's CSP forbids eval,
// so the probe only logs a violation on every page and zod parses without compiling anyway.
z.config({ jitless: true });

// @frondruntime/react 0.7 calls Promise.withResolvers whenever a reader suspends; Safari before
// 17.4 (iOS 17.0–17.3) and Chrome before 119 lack it, so every data screen would fail there.
if (typeof (Promise as { withResolvers?: unknown }).withResolvers !== "function") {
  Object.defineProperty(Promise, "withResolvers", {
    configurable: true,
    writable: true,
    value: function withResolvers<T>() {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
      });
      return { promise, resolve, reject };
    },
  });
}
