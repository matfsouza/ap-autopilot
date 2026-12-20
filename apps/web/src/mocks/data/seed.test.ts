import { describe, expect, it } from "vitest";
import { isValidCnpj } from "@ap/domain/cnpj";
import { seedInvoices } from "./seed";

const now = Date.parse("2026-12-20T12:00:00Z");

describe("seedInvoices", () => {
  const invoices = seedInvoices(now);

  it("is deterministic for the same clock", () => {
    expect(seedInvoices(now).map((invoice) => invoice.totalCentavos)).toEqual(
      invoices.map((invoice) => invoice.totalCentavos),
    );
  });

  it("only uses CNPJs with valid check digits", () => {
    expect(invoices.every((invoice) => isValidCnpj(invoice.supplierCnpj))).toBe(true);
  });

  it("keeps money in integer centavos and line items adding up to the total", () => {
    for (const invoice of invoices) {
      expect(Number.isInteger(invoice.totalCentavos)).toBe(true);
      const sum = invoice.items.reduce((acc, item) => acc + item.totalCentavos, 0);
      expect(sum).toBe(invoice.totalCentavos);
    }
  });

  it("blocks every fraud scenario and never auto-approves above the limit", () => {
    for (const invoice of invoices) {
      if (invoice.scenario === "boleto_fraud" || invoice.scenario === "duplicate") {
        expect(invoice.status).toBe("blocked");
      }
      if (invoice.decision === "auto_approve")
        expect(invoice.totalCentavos).toBeLessThanOrEqual(500_000);
    }
  });
});

describe("seed timelines", () => {
  it("never dates an event after now", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    const future = seedInvoices(now)
      .flatMap((invoice) => invoice.timeline)
      .filter((entry) => Date.parse(entry.at) > now);
    expect(future).toEqual([]);
  });
});
