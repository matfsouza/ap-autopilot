import type { WorkerConfig } from "../config.js";
import { ConsoleNotifier, type Notifier } from "./notifier.js";
import { SlackNotifier } from "./slack.js";

export function notifierFor(
  config: Pick<WorkerConfig, "SLACK_BOT_TOKEN" | "SLACK_APPROVALS_CHANNEL">,
  log: (msg: string, data: Record<string, unknown>) => void,
): Notifier {
  if (config.SLACK_BOT_TOKEN && config.SLACK_APPROVALS_CHANNEL) {
    return new SlackNotifier(config.SLACK_BOT_TOKEN, config.SLACK_APPROVALS_CHANNEL);
  }
  return new ConsoleNotifier(log);
}

export * from "./notifier.js";
export { SlackNotifier } from "./slack.js";
