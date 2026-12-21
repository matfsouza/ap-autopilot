import { db } from "./db";

const TICK_MS = 3_500;

/**
 * Stand-in for the Temporal workers: new invoices arrive by "email",
 * in-flight ones move one step per tick, and paid ones settle.
 * Sleeps while the tab is hidden so a forgotten demo tab costs nothing.
 */
export function startSimulator() {
  let timer: number | undefined;

  const tick = () => {
    const moving = db.inFlight();
    moving.forEach((invoice) => db.step(invoice));
    db.uploadsToPay().forEach((invoice) => db.step(invoice));

    if (moving.length < 2 && Math.random() < 0.45) db.receive();

    if (Math.random() < 0.35) {
      const ready = db.invoices.filter((invoice) =>
        ["auto_approved", "approved", "scheduled"].includes(invoice.status),
      );
      const invoice = ready[Math.floor(Math.random() * ready.length)];
      if (invoice) db.step(invoice);
    }
  };

  const schedule = () => {
    window.clearInterval(timer);
    if (document.visibilityState === "visible") timer = window.setInterval(tick, TICK_MS);
  };

  document.addEventListener("visibilitychange", schedule);
  schedule();
}
