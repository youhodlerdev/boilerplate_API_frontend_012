import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ProxyOptions, type UserConfig } from "vite";

const sandboxWallet = "https://b2b2x-client-gen-1.onrender.com";
const localHost = "localhost:5173";
const localOrigin = `http://${localHost}`;
const walletRoutes = /^\/(?:health|api\/(?:status|session|auth|accounts|wallet|verification|agreements))(?=[/?]|$)/;
const sandboxProxy: ProxyOptions = {
  target: sandboxWallet,
  changeOrigin: true,
  secure: true,
  headers: { origin: sandboxWallet },
  bypass(request) {
    const { host, origin, "sec-fetch-site": site } = request.headers;
    const readOnly = request.method === "GET" || request.method === "HEAD";
    const path = new URL(request.url ?? "/", localOrigin).pathname;
    // Validate the local browser origin before translating it for the hosted BFF.
    if (host !== localHost || (site && site !== "same-origin" && site !== "none") ||
        (origin && origin !== localOrigin) || (!readOnly && origin !== localOrigin) ||
        !walletRoutes.test(path)) {
      return false;
    }
  },
};

// https://vite.dev/config/
export default defineConfig(({ command, mode, isPreview }): UserConfig => ({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwindcss()],
  resolve: {
    // Radix's scroll lock injects a <style> element that the CSP refuses; see frontend/src/ui/remove-scroll.tsx.
    alias: { "react-remove-scroll": fileURLToPath(new URL("./src/ui/remove-scroll.tsx", import.meta.url)) },
  },
  build: {
    outDir: fileURLToPath(new URL("../dist/frontend", import.meta.url)),
    emptyOutDir: true,
  },
  server: command === "serve" && mode === "sandbox" && !isPreview ? {
    host: "localhost",
    port: 5173,
    strictPort: true,
    cors: false,
    fs: {
      allow: [".", "../shared", "../node_modules"].map((directory) =>
        fileURLToPath(new URL(directory, import.meta.url)),
      ),
    },
    proxy: { [walletRoutes.source]: sandboxProxy },
  } : {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/health": "http://127.0.0.1:3000",
      "/idp": "http://127.0.0.1:3000",
    },
  },
}));
