import {
  ActivityFailure,
  ApplicationFailure,
  condition,
  proxyActivities,
  setHandler,
  sleep,
} from "@temporalio/workflow";
import type { LifecycleActivities } from "../activities/types.js";
import {
  decideApproval,
  ESCALATE_AFTER,
  fieldsCorrected,
  lifecycleState,
  paymentReconciled,
  REMINDER_AFTER,
  type ApprovalCommand,
  type InvoiceLifecycleInput,
  type LifecycleState,
} from "../shared.js";

const acts = proxyActivities<LifecycleActivities>({
  startToCloseTimeout: "1 minute",
  retry: {
    initialInterval: "2 seconds",
    backoffCoefficient: 2,
    maximumInterval: "1 minute",
    maximumAttempts: 8,
  },
});

// Extraction calls an LLM; give it more time and fewer attempts before review takes over.
const extraction = proxyActivities<Pick<LifecycleActivities, "extract">>({
  startToCloseTimeout: "3 minutes",
  retry: { initialInterval: "5 seconds", backoffCoefficient: 2, maximumAttempts: 4 },
});

export async function invoiceLifecycle(input: InvoiceLifecycleInput): Promise<string> {
  const state: LifecycleState = { stage: "extracting", remindersSent: 0, escalated: false };
  let corrections: string[] = [];
  let outcome: "approved" | "rejected" | null = null;
  let reconciledWith: string | null = null;

  setHandler(lifecycleState, () => state);
  setHandler(fieldsCorrected, ({ userId }) => {
    corrections.push(userId);
  });
  setHandler(paymentReconciled, ({ bankTransactionId }) => {
    reconciledWith = bankTransactionId;
  });
  setHandler(
    decideApproval,
    async (command: ApprovalCommand) => {
      const result = await acts.recordApproval(input, command);
      if (result.result === "approved" || result.result === "rejected") outcome = result.result;
      return result;
    },
    {
      validator: (command: ApprovalCommand) => {
        if (command.action !== "approve" && command.action !== "reject") {
          throw ApplicationFailure.nonRetryable("Unknown approval action", "BadCommand");
        }
        if (state.stage !== "awaiting_approval" || outcome !== null) {
          throw ApplicationFailure.nonRetryable(
            "This invoice is not waiting for approval",
            "NotAwaitingApproval",
          );
        }
      },
    },
  );

  try {
    await extraction.extract(input);
  } catch (err) {
    if (!(err instanceof ActivityFailure)) throw err;
    // Extraction gave up: a person types the fields in instead.
  }

  let decision = await validateOnce(input, state);
  while (decision === "needs_review") {
    state.stage = "needs_review";
    await condition(() => corrections.length > 0);
    const userId = corrections.at(-1) ?? "unknown";
    corrections = [];
    await acts.reopenAfterCorrection(input, userId);
    decision = await validateOnce(input, state);
  }

  if (decision === "block") {
    state.stage = "done";
    return "blocked";
  }

  if (decision === "pending_approval") {
    state.stage = "awaiting_approval";
    await acts.requestApproval(input);
    if (!(await condition(() => outcome !== null, REMINDER_AFTER))) {
      state.remindersSent++;
      await acts.remindApprovers(input, "reminder");
      if (!(await condition(() => outcome !== null, ESCALATE_AFTER))) {
        state.escalated = true;
        await acts.remindApprovers(input, "escalation");
        await condition(() => outcome !== null);
      }
    }
    if (outcome === "rejected") {
      state.stage = "done";
      return "rejected";
    }
  }

  const payment = await acts.schedulePayment(input);
  state.stage = "scheduled";
  if (payment.waitMs > 0) await sleep(payment.waitMs);
  await acts.executePayment(input, payment.paymentId);
  state.stage = "paid";

  await condition(() => reconciledWith !== null);
  await acts.markReconciled(input, reconciledWith ?? "");
  state.stage = "done";
  return "reconciled";
}

async function validateOnce(input: InvoiceLifecycleInput, state: LifecycleState) {
  state.stage = "validating";
  return acts.validate(input);
}
