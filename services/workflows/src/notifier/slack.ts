import { formatBRL, centavos } from "@ap/domain";
import type { ApprovalRequest, Notifier } from "./notifier.js";

const HEADLINE: Record<ApprovalRequest["kind"], string> = {
  request: "Invoice waiting for approval",
  reminder: "Reminder: invoice still waiting for approval",
  escalation: "Escalated: no decision after 48 hours",
};

export function approvalBlocks(request: ApprovalRequest): unknown[] {
  const mentions = request.approverSlackIds.map((id) => `<@${id}>`).join(" ");
  const reasons = request.reasons.length
    ? request.reasons.map((r) => `• ${r}`).join("\n")
    : "• Above the auto-approval limit";
  return [
    { type: "header", text: { type: "plain_text", text: HEADLINE[request.kind] } },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*Supplier*\n${request.supplierName || "unknown"}` },
        { type: "mrkdwn", text: `*Amount*\n${formatBRL(centavos(request.totalCentavos))}` },
        { type: "mrkdwn", text: `*Invoice*\n${request.number || "-"}` },
        { type: "mrkdwn", text: `*Due*\n${request.dueDate ?? "-"}` },
      ],
    },
    { type: "section", text: { type: "mrkdwn", text: `*Why it needs a person*\n${reasons}` } },
    ...(mentions ? [{ type: "context", elements: [{ type: "mrkdwn", text: mentions }] }] : []),
    {
      type: "actions",
      elements: [
        {
          type: "button",
          style: "primary",
          text: { type: "plain_text", text: "Approve" },
          action_id: "approve",
          value: request.invoiceId,
        },
        {
          type: "button",
          style: "danger",
          text: { type: "plain_text", text: "Reject" },
          action_id: "reject",
          value: request.invoiceId,
        },
        {
          type: "button",
          text: { type: "plain_text", text: "Open" },
          url: request.link,
          action_id: "open",
        },
      ],
    },
  ];
}

export class SlackNotifier implements Notifier {
  constructor(
    private readonly token: string,
    private readonly channel: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async approvalNeeded(request: ApprovalRequest): Promise<void> {
    const res = await this.fetchImpl("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.token}`,
        "content-type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        channel: this.channel,
        text: HEADLINE[request.kind],
        blocks: approvalBlocks(request),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || body.ok !== true)
      throw new Error(`slack chat.postMessage failed: ${body.error ?? res.status}`);
  }
}
