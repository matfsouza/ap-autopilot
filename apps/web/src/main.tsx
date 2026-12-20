import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/app";
import { IS_DEMO } from "./lib/env";
import "./styles/app.css";

async function boot() {
  if (IS_DEMO) {
    const { startDemo } = await import("./mocks/browser");
    await startDemo();
  }
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing #root element");
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
