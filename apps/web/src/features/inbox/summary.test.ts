import { describe, expect, it } from "vitest";
import type { InvoiceSummary } from "@/api/types";
import { addDays, summarize, todayInBrazil } from "./summary";

function invoice(partial: Partial<InvoiceSummary>): InvoiceSummary {
  return {
    id: crypto.randomUUID(),
    status: "needs_review",
    supplierName: "Fornecedor",
    supplierCnpj: "11222333000181",
    number: "1",
    totalCentavos: 100_00,
    dueDate: null,
    receivedAt: "2026-12-21T10:00:00Z",
    flags: [],
    ...partial,
  };
}

describe("summarize", () => {
  it("counts and totals invoices per status", () => {
    const result = summarize(
      [
        invoice({ status: "needs_review", totalCentavos: 1_000_00 }),
        invoice({ status: "needs_review", totalCentavos: 250_50 }),
        invoice({ status: "blocked", totalCentavos: 9_000_00 }),
      ],
      "2026-12-21",
    );
    expect(result.byStatus.needs_review).toEqual({ count: 2, totalCentavos: 1_250_50 });
    expect(result.byStatus.blocked).toEqual({ count: 1, totalCentavos: 9_000_00 });
    expect(result.byStatus.paid).toBeUndefined();
  });

  it("sums only payable invoices due within the next 7 days", () => {
    const result = summarize(
      [
        invoice({ status: "scheduled", dueDate: "2026-12-21", totalCentavos: 100_00 }),
        invoice({ status: "approved", dueDate: "2026-12-28", totalCentavos: 200_00 }),
        invoice({ status: "auto_approved", dueDate: "2026-12-29", totalCentavos: 400_00 }),
        invoice({ status: "scheduled", dueDate: "2026-12-20", totalCentavos: 800_00 }),
        invoice({ status: "paid", dueDate: "2026-12-22", totalCentavos: 1_600_00 }),
        invoice({ status: "approved", dueDate: null, totalCentavos: 3_200_00 }),
      ],
      "2026-12-21",
    );
    expect(result.dueThisWeek).toEqual({ count: 2, totalCentavos: 300_00 });
  });

  it("handles an empty list", () => {
    expect(summarize([], "2026-12-21")).toEqual({
      byStatus: {},
      dueThisWeek: { count: 0, totalCentavos: 0 },
    });
  });
});

describe("dates", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2028-02-27", 2)).toBe("2028-02-29");
  });

  it("uses the São Paulo calendar day", () => {
    expect(todayInBrazil(new Date("2026-12-22T02:30:00Z"))).toBe("2026-12-21");
  });
});
