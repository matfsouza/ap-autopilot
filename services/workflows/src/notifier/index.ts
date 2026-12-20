import type { WorkerConfig } from "../config.js";
import { ConsoleNotifier, type Notifier } from "./notifier.js";

export function notifierFor(
  _config: Pick<WorkerConfig, "SLACK_BOT_TOKEN" | "SLACK_APPROVALS_CHANNEL">,
  log: (msg: string, data: Record<string, unknown>) => void,
): Notifier {
  return new ConsoleNotifier(log);
}

export * from "./notifier.js";
