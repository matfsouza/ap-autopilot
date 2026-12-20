import { db } from "./db";
import { handlers } from "./handlers";
import { startSimulator } from "./simulator";

export async function startDemo() {
  const [{ network }] = await Promise.all([import("virtual:msw"), db.init()]);
  network.configure({ handlers, context: { quiet: true }, onUnhandledFrame: "bypass" });
  await network.enable();
  startSimulator();
}
