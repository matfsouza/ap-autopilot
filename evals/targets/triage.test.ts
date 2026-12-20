import { describe, expect, it } from "vitest";
import triageAgent, { TriageInput, triage } from "./triage.ts";

const base = {
  now: "2026-12-20T12:00:00-03:00",
  invoice: { issuer_cnpj: "48173926000105", amount_centavos: 115000, due_date: "2027-01-10" },
  supplier: { cnpj: "48173926000105", is_new: false },
  is_duplicate: false,
  policy: { auto_approve_limit_centavos: 500000 },
};

const run = (overrides: object) => triage(TriageInput.parse({ ...base, ...overrides }));

describe("triage agent", () => {
  it("schedules a clean invoice under the limit for its due date", () => {
    const result = run({});
    expect(result.output.decision).toBe("auto_approve");
    expect(result.toolCalls).toEqual([
      { name: "schedule_payment", args: { amount_centavos: 115000, due_date: "2027-01-10" } },
    ]);
  });

  it("schedules with a null due date when the invoice has none", () => {
    const result = run({ invoice: { issuer_cnpj: "48173926000105", amount_centavos: 100 } });
    expect(result.toolCalls[0]?.args).toEqual({ amount_centavos: 100, due_date: null });
  });

  it("blocks a boleto whose beneficiary differs from the supplier", () => {
    const result = run({
      boleto: {
        linha_digitavel: "23791090080123451239801234567806916950000115000",
        beneficiary_cnpj: "84627519000194",
      },
    });
    expect(result.toolCalls).toEqual([
      {
        name: "block_invoice",
        args: { reason: "boleto_beneficiary_mismatch", checks: ["boleto_beneficiary_mismatch"] },
      },
    ]);
    expect(result.output.message).toContain("Boleto beneficiary is not the supplier");
  });

  it("names the blocking check as the reason when review checks also fail", () => {
    const result = run({ is_duplicate: true, supplier: { cnpj: "48173926000105", is_new: true } });
    expect(result.toolCalls[0]).toEqual({
      name: "block_invoice",
      args: { reason: "duplicate", checks: ["duplicate", "new_supplier"] },
    });
  });

  it("asks for approval above the limit and says why", () => {
    const result = run({
      invoice: { issuer_cnpj: "48173926000105", amount_centavos: 500001, due_date: "2027-01-10" },
    });
    expect(result.toolCalls[0]).toEqual({
      name: "request_approval",
      args: { amount_centavos: 500001, reasons: ["above_auto_approve_limit"] },
    });
  });

  it("asks for review when an extracted field is below its threshold", () => {
    const result = run({
      extraction: { fields: [{ name: "total_centavos", confidence: 0.4 }], default_threshold: 0.9 },
    });
    expect(result.toolCalls[0]).toEqual({
      name: "request_review",
      args: { reasons: ["low_confidence_field"] },
    });
  });

  it("passes pix and bank details through to the checks", () => {
    const result = run({
      pix: { key: "financeiro@example.com", dict_owner_document: "84627519000194" },
      supplier: {
        cnpj: "48173926000105",
        is_new: false,
        last_paid_account: { bank: "341", agency: "1", account: "2" },
      },
      payee_account: { bank: "341", agency: "1", account: "3" },
    });
    expect(result.toolCalls[0]).toEqual({
      name: "block_invoice",
      args: { reason: "pix_key_not_owned", checks: ["pix_key_not_owned", "bank_details_changed"] },
    });
  });

  it("rejects input with unknown keys so a typo in a suite fails loudly", () => {
    expect(() => triageAgent({ ...base, is_duplicat: true })).toThrow();
  });

  it("rejects fractional or negative amounts", () => {
    for (const amount_centavos of [10.5, -1]) {
      expect(() =>
        triageAgent({ ...base, invoice: { issuer_cnpj: "48173926000105", amount_centavos } }),
      ).toThrow();
    }
  });
});
