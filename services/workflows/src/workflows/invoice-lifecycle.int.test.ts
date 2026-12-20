import { fileURLToPath } from "node:url";
import type { Decision } from "@ap/domain";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LifecycleActivities } from "../activities/types.js";
import {
  decideApproval,
  fieldsCorrected,
  lifecycleState,
  paymentReconciled,
  type ApprovalOutcome,
} from "../shared.js";

let env: TestWorkflowEnvironment;
const workflowsPath = fileURLToPath(new URL("./index.ts", import.meta.url));

beforeAll(async () => {
  if (process.platform === "win32") return;
  env = await TestWorkflowEnvironment.createTimeSkipping();
}, 120_000);

afterAll(async () => {
  await env?.teardown();
});

interface Script {
  decisions: Decision[];
  approval?: ApprovalOutcome;
  extractFails?: boolean;
  scheduleFailures?: number;
}

function fakeActivities(script: Script) {
  const calls: string[] = [];
  let decisions = [...script.decisions];
  let scheduleFailures = script.scheduleFailures ?? 0;
  const activities: LifecycleActivities = {
    extract: async () => {
      calls.push("extract");
      if (script.extractFails) throw new Error("extractor down");
      return { source: "llm", failed: false };
    },
    validate: async () => {
      calls.push("validate");
      const [next, ...rest] = decisions;
      decisions = rest;
      return next ?? "auto_approve";
    },
    reopenAfterCorrection: async () => void calls.push("reopen"),
    requestApproval: async () => void calls.push("requestApproval"),
    remindApprovers: async (_input, kind) => void calls.push(kind),
    recordApproval: async (_input, command) => {
      calls.push(`record:${command.action}`);
      return script.approval ?? { result: command.action === "approve" ? "approved" : "rejected" };
    },
    schedulePayment: async () => {
      calls.push("schedulePayment");
      if (scheduleFailures-- > 0) throw new Error("db hiccup");
      return { paymentId: "p1", scheduledFor: "2027-01-10", waitMs: 3 * 24 * 3600 * 1000 };
    },
    executePayment: async () => void calls.push("executePayment"),
    markReconciled: async () => void calls.push("markReconciled"),
  };
  return { activities, calls };
}

async function run(
  script: Script,
  drive: (handle: ReturnType<typeof env.client.workflow.getHandle>) => Promise<void>,
) {
  const { activities, calls } = fakeActivities(script);
  const taskQueue = `test-${Math.random().toString(36).slice(2)}`;
  const worker = await Worker.create({
    connection: env.nativeConnection,
    taskQueue,
    workflowsPath,
    activities,
  });
  const result = await worker.runUntil(async () => {
    const handle = await env.client.workflow.start("invoiceLifecycle", {
      taskQueue,
      workflowId: `wf-${taskQueue}`,
      args: [{ tenantId: "t", invoiceId: "i" }],
    });
    await drive(handle);
    return handle.result();
  });
  return { result, calls };
}

async function waitForStage(
  handle: ReturnType<typeof env.client.workflow.getHandle>,
  stage: string,
) {
  // env.sleep moves the test server clock, so retries and payment dates pass instantly.
  for (let i = 0; i < 200; i++) {
    if ((await handle.query(lifecycleState)).stage === stage) return;
    await env.sleep("30 minutes");
  }
  throw new Error(`workflow never reached ${stage}`);
}

// The time-skipping test server (a GraalVM binary) cannot open its NIO selector on some
// Windows builds. CI runs these on Linux; locally use scripts/test-integration-linux.sh.
describe.skipIf(process.platform === "win32")("invoiceLifecycle", () => {
  it("auto-approves, pays once and waits for reconciliation", async () => {
    const { result, calls } = await run({ decisions: ["auto_approve"] }, async (handle) => {
      await waitForStage(handle, "paid");
      await handle.signal(paymentReconciled, { bankTransactionId: "tx1" });
    });
    expect(result).toBe("reconciled");
    expect(calls).toEqual([
      "extract",
      "validate",
      "schedulePayment",
      "executePayment",
      "markReconciled",
    ]);
  });

  it("stops at block without scheduling anything", async () => {
    const { result, calls } = await run({ decisions: ["block"] }, async () => undefined);
    expect(result).toBe("blocked");
    expect(calls).not.toContain("schedulePayment");
  });

  it("goes to review when extraction fails and resumes after a correction", async () => {
    const { result, calls } = await run(
      { decisions: ["needs_review", "block"], extractFails: true },
      async (handle) => {
        await waitForStage(handle, "needs_review");
        await handle.signal(fieldsCorrected, { userId: "u1" });
      },
    );
    expect(result).toBe("blocked");
    expect(calls.filter((c) => c === "extract").length).toBe(4);
    expect(calls).toContain("reopen");
  });

  it("reminds after 24 hours and escalates after 48 hours of silence", async () => {
    const { calls } = await run({ decisions: ["pending_approval"] }, async (handle) => {
      await waitForStage(handle, "awaiting_approval");
      await env.sleep("49 hours");
      const state = await handle.query(lifecycleState);
      expect(state).toMatchObject({ remindersSent: 1, escalated: true });
      const outcome = await handle.executeUpdate(decideApproval, {
        args: [{ action: "reject", userId: "u2", comment: "not ours" }],
      });
      expect(outcome).toEqual({ result: "rejected" });
    });
    expect(calls).toEqual([
      "extract",
      "validate",
      "requestApproval",
      "reminder",
      "escalation",
      "record:reject",
    ]);
  });

  it("refuses an approval before the invoice is waiting for one", async () => {
    await run({ decisions: ["needs_review", "block"] }, async (handle) => {
      await waitForStage(handle, "needs_review");
      await expect(
        handle.executeUpdate(decideApproval, {
          args: [{ action: "approve", userId: "u", comment: null }],
        }),
      ).rejects.toMatchObject({
        cause: { message: expect.stringMatching(/not waiting for approval/) },
      });
      await handle.signal(fieldsCorrected, { userId: "u1" });
    });
  });

  it("keeps waiting when the approval was denied by policy", async () => {
    const { calls } = await run(
      {
        decisions: ["pending_approval"],
        approval: { result: "denied", reason: "registered_by_approver" },
      },
      async (handle) => {
        await waitForStage(handle, "awaiting_approval");
        const outcome = await handle.executeUpdate(decideApproval, {
          args: [{ action: "approve", userId: "uploader", comment: null }],
        });
        expect(outcome).toEqual({ result: "denied", reason: "registered_by_approver" });
        expect((await handle.query(lifecycleState)).stage).toBe("awaiting_approval");
        await handle.terminate("test done");
      },
    ).catch((error: unknown) => ({ result: String(error), calls: [] as string[] }));
    expect(calls).not.toContain("schedulePayment");
  });

  it("retries a failed schedule step and still pays exactly once", async () => {
    const { calls } = await run(
      { decisions: ["auto_approve"], scheduleFailures: 2 },
      async (handle) => {
        await waitForStage(handle, "paid");
        await handle.signal(paymentReconciled, { bankTransactionId: "tx" });
      },
    );
    expect(calls.filter((c) => c === "schedulePayment")).toHaveLength(3);
    expect(calls.filter((c) => c === "executePayment")).toHaveLength(1);
  });
});
