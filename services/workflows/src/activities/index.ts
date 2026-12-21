import type { ActivityDeps } from "./context.js";
import { recordApproval, remindApprovers, requestApproval } from "./approval.js";
import { extract } from "./extract.js";
import {
  checkPayment,
  markReconciled,
  retryPayment,
  schedulePayment,
  submitPayment,
} from "./payment.js";
import type { LifecycleActivities } from "./types.js";
import { reopenAfterCorrection, validate } from "./validate.js";

export function createActivities(deps: ActivityDeps): LifecycleActivities {
  return {
    extract: (input) => extract(deps, input),
    validate: (input) => validate(deps, input),
    reopenAfterCorrection: (input, userId) => reopenAfterCorrection(deps, input, userId),
    requestApproval: (input) => requestApproval(deps, input),
    remindApprovers: (input, kind) => remindApprovers(deps, input, kind),
    recordApproval: (input, command) => recordApproval(deps, input, command),
    schedulePayment: (input) => schedulePayment(deps, input),
    submitPayment: (input, paymentId) => submitPayment(deps, input, paymentId),
    checkPayment: (input, paymentId) => checkPayment(deps, input, paymentId),
    retryPayment: (input, paymentId, userId) => retryPayment(deps, input, paymentId, userId),
    markReconciled: (input, txId) => markReconciled(deps, input, txId),
  };
}

export type { ActivityDeps } from "./context.js";
export type { LifecycleActivities } from "./types.js";
