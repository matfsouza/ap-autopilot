import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

function App() {
  return <main>AP Autopilot</main>;
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
