import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/app.css";

function App() {
  return <main className="p-8 font-sans text-ink">AP Autopilot</main>;
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
