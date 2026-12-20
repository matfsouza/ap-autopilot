import { describe, expect, it } from "vitest";
import { failed, passed, type CheckResult } from "./check-result.js";
import { decide, statusPathFor, type Decision } from "./decision.js";
import { canTransition, type InvoiceStatus } from "./invoice.js";
import { centavos } from "./money.js";

const policy = { autoApproveLimit: centavos(200_000) };
const clean: CheckResult[] = [passed("duplicate", "ok"), passed("cnpj_invalid", "ok")];

describe("decide", () => {
  it("auto-approves clean invoices up to the limit", () => {
    expect(decide(clean, centavos(200_000), policy)).toBe("auto_approve");
    expect(decide([], centavos(0), policy)).toBe("auto_approve");
  });

  it("sends clean invoices above the limit to approval", () => {
    expect(decide(clean, centavos(200_001), policy)).toBe("pending_approval");
  });

  it("blocks on any block, even with review failures around it", () => {
    const checks = [
      failed("low_confidence_field", "review", "x"),
      failed("boleto_beneficiary_mismatch", "block", "x"),
    ];
    expect(decide(checks, centavos(1), policy)).toBe("block");
  });

  it("sends extraction problems back to review instead of approval", () => {
    expect(decide([failed("low_confidence_field", "review", "x")], centavos(1), policy)).toBe(
      "needs_review",
    );
    expect(decide([failed("cnpj_invalid", "review", "x")], centavos(1), policy)).toBe(
      "needs_review",
    );
  });

  it("sends other review findings to approval, whatever the amount", () => {
    expect(decide([failed("new_supplier", "review", "x")], centavos(1), policy)).toBe(
      "pending_approval",
    );
  });

  it("ignores passed checks whatever their severity says", () => {
    const odd: CheckResult = { code: "duplicate", passed: true, severity: "block", reason: "ok" };
    expect(decide([odd], centavos(1), policy)).toBe("auto_approve");
  });
});

describe("statusPathFor", () => {
  it.each<Decision>(["block", "needs_review", "auto_approve", "pending_approval"])(
    "gives a path the state machine accepts for %s",
    (decision) => {
      let current: InvoiceStatus = "extracted";
      for (const next of statusPathFor(decision)) {
        expect(canTransition(current, next)).toBe(true);
        current = next;
      }
    },
  );
});
