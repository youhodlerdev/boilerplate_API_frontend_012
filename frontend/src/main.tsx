import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { DataRoot, startRuntime } from "./data/runtime";
import { App } from "./routes.tsx";

await startRuntime();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DataRoot>
      <App />
    </DataRoot>
  </StrictMode>,
);
