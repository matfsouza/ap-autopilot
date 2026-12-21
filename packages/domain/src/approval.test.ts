import { describe, expect, it } from "vitest";
import {
  ApprovalPolicyError,
  approvalsNeeded,
  canApprove,
  canRetryPayment,
  defineApprovalPolicy,
  isFullyApproved,
  requiredApprover,
  type ApprovalPolicy,
  type InvoiceForApproval,
} from "./approval.js";
import { MoneyError, centavos } from "./money.js";

const policy = defineApprovalPolicy({
  autoApproveLimit: centavos(200_000),
  limits: { analyst: centavos(500_000), manager: centavos(5_000_000), director: null },
  dualApprovalAbove: centavos(10_000_000),
});

const ana = { userId: "ana", role: "analyst" } as const;
const marcos = { userId: "marcos", role: "manager" } as const;
const diana = { userId: "diana", role: "director" } as const;
const davi = { userId: "davi", role: "director" } as const;

function invoice(amount: number, extra: Partial<InvoiceForApproval> = {}): InvoiceForApproval {
  return { amount: centavos(amount), registeredBy: "rafa", approvals: [], ...extra };
}

describe("requiredApprover", () => {
  it.each([
    [1, "analyst"],
    [500_000, "analyst"],
    [500_001, "manager"],
    [5_000_000, "manager"],
    [5_000_001, "director"],
    [Number.MAX_SAFE_INTEGER, "director"],
  ])("sends %i centavos to the %s", (amount, role) => {
    expect(requiredApprover(centavos(amount), policy)).toBe(role);
  });

  it("returns null when every role has a limit and the amount is above all of them", () => {
    const capped: ApprovalPolicy = {
      ...policy,
      limits: { ...policy.limits, director: centavos(9_000_000) },
    };
    expect(requiredApprover(centavos(9_000_001), capped)).toBeNull();
  });
});

describe("canApprove", () => {
  it("lets a manager approve inside the manager limit", () => {
    expect(canApprove(marcos, invoice(1_000_000), policy)).toEqual({ allowed: true });
  });

  it("refuses an analyst above the analyst limit", () => {
    expect(canApprove(ana, invoice(1_000_000), policy)).toEqual({
      allowed: false,
      reason: "above_limit",
    });
  });

  it("refuses the person who registered the invoice, even a director", () => {
    const own = invoice(100, { registeredBy: "diana" });
    expect(canApprove(diana, own, policy)).toEqual({
      allowed: false,
      reason: "registered_by_approver",
    });
  });

  it("refuses the person who changed the supplier bank details", () => {
    const changed = invoice(100, { bankDetailsChangedBy: "marcos" });
    expect(canApprove(marcos, changed, policy)).toEqual({
      allowed: false,
      reason: "changed_bank_details",
    });
  });

  it("refuses a second approval from the same person", () => {
    const big = invoice(20_000_000, { approvals: [diana] });
    expect(canApprove(diana, big, policy)).toEqual({ allowed: false, reason: "already_approved" });
  });

  it("refuses once the invoice already has every approval it needs", () => {
    expect(canApprove(diana, invoice(100, { approvals: [ana] }), policy)).toEqual({
      allowed: false,
      reason: "already_complete",
    });
  });

  it("asks for a second director above the dual approval threshold", () => {
    const big = invoice(20_000_000, { approvals: [diana] });
    expect(isFullyApproved(big, policy)).toBe(false);
    expect(canApprove(davi, big, policy)).toEqual({ allowed: true });
    expect(isFullyApproved({ ...big, approvals: [diana, davi] }, policy)).toBe(true);
  });
});

describe("canRetryPayment", () => {
  it("lets someone within the limit send a failed payment again, even after approving it", () => {
    const approved = invoice(1_000_000, { approvals: [marcos] });
    expect(canRetryPayment(marcos, approved, policy)).toEqual({ allowed: true });
  });

  it("refuses the person who registered the invoice", () => {
    expect(canRetryPayment(diana, invoice(100, { registeredBy: "diana" }), policy)).toEqual({
      allowed: false,
      reason: "registered_by_approver",
    });
  });

  it("refuses the person who changed the supplier bank details after the failure", () => {
    const changed = invoice(100, { bankDetailsChangedBy: "davi" });
    expect(canRetryPayment(davi, changed, policy)).toEqual({
      allowed: false,
      reason: "changed_bank_details",
    });
  });

  it("refuses an amount above the person's limit", () => {
    expect(canRetryPayment(ana, invoice(1_000_000), policy)).toEqual({
      allowed: false,
      reason: "above_limit",
    });
  });
});

describe("isFullyApproved", () => {
  it("needs one approval under the dual threshold and two above it", () => {
    expect(approvalsNeeded(centavos(10_000_000), policy)).toBe(1);
    expect(approvalsNeeded(centavos(10_000_001), policy)).toBe(2);
    const single: ApprovalPolicy = {
      autoApproveLimit: policy.autoApproveLimit,
      limits: policy.limits,
    };
    expect(approvalsNeeded(centavos(10_000_001), single)).toBe(1);
  });

  it("ignores approvals that should never have been recorded", () => {
    const tampered = invoice(1_000_000, {
      registeredBy: "rafa",
      bankDetailsChangedBy: "marcos",
      approvals: [{ userId: "rafa", role: "director" }, marcos, ana],
    });
    expect(isFullyApproved(tampered, policy)).toBe(false);
  });

  it("does not count the same person twice", () => {
    expect(isFullyApproved(invoice(20_000_000, { approvals: [diana, diana] }), policy)).toBe(false);
  });
});

describe("defineApprovalPolicy", () => {
  it("refuses limits that shrink as the role goes up", () => {
    expect(() =>
      defineApprovalPolicy({
        autoApproveLimit: centavos(0),
        limits: { analyst: centavos(500_000), manager: centavos(100_000), director: null },
      }),
    ).toThrow(ApprovalPolicyError);
  });

  it("refuses an auto-approval limit nobody could approve by hand", () => {
    expect(() =>
      defineApprovalPolicy({
        autoApproveLimit: centavos(1_000_000),
        limits: { analyst: centavos(1), manager: centavos(2), director: centavos(3) },
      }),
    ).toThrow(ApprovalPolicyError);
  });

  it("refuses a fractional auto-approval limit", () => {
    expect(() =>
      defineApprovalPolicy({
        autoApproveLimit: 10.5 as ReturnType<typeof centavos>,
        limits: { analyst: null, manager: null, director: null },
      }),
    ).toThrow(MoneyError);
  });
});
