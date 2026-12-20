import { describe, expect, it } from "vitest";
import type { ApprovalRequest } from "./notifier.js";
import { approvalBlocks, SlackNotifier } from "./slack.js";

const request: ApprovalRequest = {
  tenantId: "t",
  invoiceId: "7d1c2a3e-1111-4c4c-8888-123456789abc",
  supplierName: "Papelaria Ficticia",
  number: "1234",
  totalCentavos: 115_000,
  dueDate: "2027-01-15",
  reasons: ["First invoice from this supplier"],
  requiredRole: "manager",
  approverSlackIds: ["U123"],
  link: "http://localhost:3000/invoices/x",
  kind: "request",
};

describe("SlackNotifier", () => {
  it("posts approve and reject buttons carrying the invoice id", async () => {
    const calls: { url: string; body: string }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      return new Response(JSON.stringify({ ok: true }));
    }) as unknown as typeof fetch;
    await new SlackNotifier("xoxb-test", "C1", fake).approvalNeeded(request);
    const body = JSON.parse(calls[0]?.body ?? "{}");
    expect(calls[0]?.url).toBe("https://slack.com/api/chat.postMessage");
    expect(JSON.stringify(body.blocks)).toContain("R$ 1.150,00");
    const actions = body.blocks.find((b: { type: string }) => b.type === "actions").elements;
    expect(
      actions.slice(0, 2).map((a: { action_id: string; value: string }) => [a.action_id, a.value]),
    ).toEqual([
      ["approve", request.invoiceId],
      ["reject", request.invoiceId],
    ]);
  });

  it("throws when Slack says no, so Temporal retries", async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify({ ok: false, error: "channel_not_found" }),
      )) as unknown as typeof fetch;
    await expect(new SlackNotifier("x", "C1", fake).approvalNeeded(request)).rejects.toThrow(
      /channel_not_found/,
    );
  });

  it("mentions the approvers and lists the reasons", () => {
    const text = JSON.stringify(approvalBlocks({ ...request, kind: "escalation" }));
    expect(text).toContain("<@U123>");
    expect(text).toContain("First invoice from this supplier");
    expect(text).toContain("Escalated");
  });
});
