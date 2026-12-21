import { describe, expect, it } from "vitest";
import {
  INVOICE_STATUSES,
  InvalidTransitionError,
  assertTransition,
  canTransition,
  isInvoiceStatus,
  isTerminal,
  nextStatuses,
  type InvoiceStatus,
} from "./invoice.js";

describe("invoice lifecycle", () => {
  it.each<[InvoiceStatus, InvoiceStatus]>([
    ["received", "extracted"],
    ["extracted", "needs_review"],
    ["needs_review", "extracted"],
    ["extracted", "validated"],
    ["validated", "blocked"],
    ["validated", "auto_approved"],
    ["validated", "pending_approval"],
    ["pending_approval", "approved"],
    ["pending_approval", "rejected"],
    ["auto_approved", "scheduled"],
    ["approved", "scheduled"],
    ["scheduled", "paid"],
    ["scheduled", "payment_failed"],
    ["payment_failed", "scheduled"],
    ["paid", "reconciled"],
  ])("allows %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it.each<[InvoiceStatus, InvoiceStatus]>([
    ["received", "paid"],
    ["needs_review", "validated"],
    ["validated", "scheduled"],
    ["pending_approval", "scheduled"],
    ["blocked", "approved"],
    ["rejected", "approved"],
    ["paid", "scheduled"],
    ["reconciled", "paid"],
    ["payment_failed", "paid"],
    ["paid", "payment_failed"],
    ["approved", "approved"],
  ])("refuses %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => assertTransition(from, to)).toThrow(InvalidTransitionError);
  });

  it("only reaches a failed payment from a payment that was sent", () => {
    expect(INVOICE_STATUSES.filter((s) => canTransition(s, "payment_failed"))).toEqual([
      "scheduled",
    ]);
  });

  it("never lets a payment skip approval", () => {
    const reachesScheduled = INVOICE_STATUSES.filter((s) => canTransition(s, "scheduled"));
    expect(reachesScheduled.sort()).toEqual(["approved", "auto_approved", "payment_failed"]);
  });

  it("puts the statuses in the error", () => {
    const error = new InvalidTransitionError("paid", "received");
    expect(error.message).toBe('Invoice cannot go from "paid" to "received"');
    expect(error.from).toBe("paid");
    expect(error.to).toBe("received");
  });

  it("treats blocked, rejected and reconciled as terminal", () => {
    expect(INVOICE_STATUSES.filter(isTerminal).sort()).toEqual([
      "blocked",
      "reconciled",
      "rejected",
    ]);
    expect(nextStatuses("validated")).toEqual(["blocked", "auto_approved", "pending_approval"]);
  });

  it("recognises status strings coming from the outside", () => {
    expect(isInvoiceStatus("paid")).toBe(true);
    expect(isInvoiceStatus("PAID")).toBe(false);
    expect(isInvoiceStatus("toString")).toBe(false);
    expect(isInvoiceStatus(42)).toBe(false);
  });
});
