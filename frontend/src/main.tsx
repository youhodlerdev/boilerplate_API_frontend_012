import "./polyfills";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { DataRoot, startRuntime } from "./data/runtime";
import { reportDefect } from "./reporting";
import { App } from "./routes.tsx";

await startRuntime();
// A render error outside every DataBoundary unmounts the app; report it as the defect it is.
createRoot(document.getElementById("root")!, {
  onUncaughtError: (error) => reportDefect(error, "react.root"),
}).render(
  <StrictMode>
    <DataRoot>
      <App />
    </DataRoot>
  </StrictMode>,
);
