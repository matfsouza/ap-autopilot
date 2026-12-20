import { describe, expect, it } from "vitest";
import { buildLinhaDigitavel } from "../test/support/boleto-builder.js";
import { buildChave } from "../test/support/nfe-builder.js";
import { localDate } from "./calendar.js";
import {
  runInvoiceChecks,
  type CheckCode,
  type CheckResult,
  type InvoiceCheckContext,
} from "./checks.js";
import { parseQuantity } from "./decimal.js";
import { threeWayMatch } from "./matching.js";
import { centavos } from "./money.js";

const SUPPLIER = "11222333000181";
const OTHER = "45997418000153";

function context(overrides: Partial<InvoiceCheckContext> = {}): InvoiceCheckContext {
  return {
    now: new Date("2026-12-20T15:00:00Z"),
    invoice: { issuerCnpj: SUPPLIER, amount: centavos(115_000), dueDate: localDate("2027-01-15") },
    supplier: { cnpj: SUPPLIER, isNew: false },
    isDuplicate: false,
    ...overrides,
  };
}

function find(results: CheckResult[], code: CheckCode): CheckResult | undefined {
  return results.find((result) => result.code === code);
}

describe("runInvoiceChecks", () => {
  it("passes a clean invoice from a known supplier", () => {
    const results = runInvoiceChecks(context());
    expect(results.every((result) => result.passed && result.severity === "info")).toBe(true);
    expect(results.map((r) => r.code)).toEqual([
      "cnpj_invalid",
      "duplicate",
      "new_supplier",
      "due_date_past",
    ]);
  });

  it("blocks a duplicate", () => {
    expect(find(runInvoiceChecks(context({ isDuplicate: true })), "duplicate")).toMatchObject({
      passed: false,
      severity: "block",
    });
  });

  it("sends an invalid issuer CNPJ to review", () => {
    const ctx = context({ invoice: { issuerCnpj: "11222333000180", amount: centavos(1) } });
    expect(find(runInvoiceChecks(ctx), "cnpj_invalid")).toMatchObject({
      passed: false,
      severity: "review",
    });
  });

  it("flags a new supplier and a past due date", () => {
    const results = runInvoiceChecks(
      context({
        supplier: { cnpj: SUPPLIER, isNew: true },
        invoice: { issuerCnpj: SUPPLIER, amount: centavos(1), dueDate: localDate("2026-12-19") },
      }),
    );
    expect(find(results, "new_supplier")?.passed).toBe(false);
    expect(find(results, "due_date_past")).toMatchObject({
      passed: false,
      reason: "Due date 2026-12-19 has already passed",
    });
  });

  it("uses Brasília time for today: a bill due 2026-12-20 is not late at 23:30 local", () => {
    const ctx = context({
      now: new Date("2026-12-21T02:30:00Z"),
      invoice: { issuerCnpj: SUPPLIER, amount: centavos(1), dueDate: localDate("2026-12-20") },
    });
    expect(find(runInvoiceChecks(ctx), "due_date_past")?.passed).toBe(true);
  });

  describe("NF-e", () => {
    it("blocks a broken signature and a broken chave", () => {
      const results = runInvoiceChecks(
        context({
          nfe: {
            chaveAcesso: `${buildChave().slice(0, 43)}0`,
            signature: { valid: false, reason: "digest_mismatch", detail: "changed" },
          },
        }),
      );
      expect(find(results, "nfe_signature_invalid")).toMatchObject({
        severity: "block",
        reason: "NF-e signature failed: digest_mismatch",
      });
      expect(find(results, "chave_acesso_invalid")?.severity).toBe("block");
    });

    it("passes a valid NF-e", () => {
      const results = runInvoiceChecks(
        context({
          nfe: { chaveAcesso: buildChave(), signature: { valid: true, certificate: "MII" } },
        }),
      );
      expect(find(results, "nfe_signature_invalid")?.passed).toBe(true);
      expect(find(results, "chave_acesso_invalid")?.passed).toBe(true);
    });
  });

  describe("purchase order", () => {
    const q = parseQuantity;
    const po = { lines: [{ code: "X", quantity: q("10"), unitPrice: centavos(10_000) }] };

    it("asks for review when the PO is missing", () => {
      expect(find(runInvoiceChecks(context({ match: null })), "po_missing")?.severity).toBe(
        "review",
      );
    });

    it("skips the PO checks when the company does not use POs", () => {
      expect(find(runInvoiceChecks(context()), "po_missing")).toBeUndefined();
    });

    it("reports quantity and amount problems from the match", () => {
      const match = threeWayMatch({
        invoice: {
          lines: [{ code: "X", quantity: q("12"), total: centavos(150_000) }],
          total: centavos(150_000),
        },
        po,
        receipt: { lines: [{ code: "X", quantity: q("12") }] },
      });
      const results = runInvoiceChecks(context({ match }));
      expect(find(results, "quantity_mismatch")).toMatchObject({
        passed: false,
        reason: "Item X: quantity exceeds order",
      });
      expect(find(results, "amount_mismatch")).toMatchObject({
        passed: false,
        reason: "Invoice differs from the order by R$ 300,00",
      });
    });

    it("passes a matching invoice", () => {
      const match = threeWayMatch({
        invoice: {
          lines: [{ code: "X", quantity: q("10"), total: centavos(100_000) }],
          total: centavos(100_000),
        },
        po,
        receipt: { lines: [{ code: "X", quantity: q("10") }] },
      });
      const results = runInvoiceChecks(context({ match }));
      expect(results.filter((r) => !r.passed)).toEqual([]);
    });
  });

  describe("boleto", () => {
    const linha = buildLinhaDigitavel({ amount: 115_000, factor: 1700 });

    it("passes a boleto issued by the supplier for the invoice amount", () => {
      const results = runInvoiceChecks(
        context({ boleto: { linhaDigitavel: linha, beneficiaryCnpj: SUPPLIER } }),
      );
      expect(results.filter((r) => r.code.startsWith("boleto")).every((r) => r.passed)).toBe(true);
    });

    it("blocks a boleto whose beneficiary is another company", () => {
      const results = runInvoiceChecks(
        context({ boleto: { linhaDigitavel: linha, beneficiaryCnpj: OTHER } }),
      );
      expect(find(results, "boleto_beneficiary_mismatch")).toMatchObject({
        passed: false,
        severity: "block",
      });
    });

    it("blocks a beneficiary with an invalid CNPJ", () => {
      const results = runInvoiceChecks(
        context({ boleto: { linhaDigitavel: linha, beneficiaryCnpj: "00000000000000" } }),
      );
      expect(find(results, "boleto_beneficiary_mismatch")?.severity).toBe("block");
    });

    it("blocks a boleto with broken check digits", () => {
      const broken = `${linha.slice(0, 46)}${(Number(linha[46]) + 1) % 10}`;
      const results = runInvoiceChecks(context({ boleto: { linhaDigitavel: broken } }));
      expect(find(results, "boleto_invalid")).toMatchObject({ passed: false, severity: "block" });
      expect(find(results, "boleto_amount_mismatch")).toBeUndefined();
    });

    it("reviews a boleto amount that differs from the invoice", () => {
      const other = buildLinhaDigitavel({ amount: 120_000 });
      expect(
        find(
          runInvoiceChecks(context({ boleto: { linhaDigitavel: other } })),
          "boleto_amount_mismatch",
        ),
      ).toMatchObject({
        severity: "review",
        reason: "Boleto is R$ 1.200,00, invoice is R$ 1.150,00",
      });
    });

    it("does not compare amounts on an open-amount boleto", () => {
      const open = buildLinhaDigitavel({ amount: 0 });
      expect(
        find(
          runInvoiceChecks(context({ boleto: { linhaDigitavel: open } })),
          "boleto_amount_mismatch",
        ),
      ).toBeUndefined();
    });
  });

  describe("pix and bank account", () => {
    it.each([
      [{ key: SUPPLIER }, true, "info"],
      [{ key: OTHER }, false, "block"],
      [{ key: "fin@fornecedor.com.br" }, false, "review"],
      [{ key: "fin@fornecedor.com.br", dictOwnerDocument: SUPPLIER }, true, "info"],
    ])("checks pix key %j", (pix, ok, severity) => {
      expect(find(runInvoiceChecks(context({ pix })), "pix_key_not_owned")).toMatchObject({
        passed: ok,
        severity,
      });
    });

    const last = { bank: "341", agency: "0001", account: "12345-6" };

    it("ignores formatting when comparing bank accounts", () => {
      const results = runInvoiceChecks(
        context({
          supplier: { cnpj: SUPPLIER, isNew: false, lastPaidAccount: last },
          payeeAccount: { bank: "341", agency: "1", account: "123456" },
        }),
      );
      expect(find(results, "bank_details_changed")?.passed).toBe(true);
    });

    it("flags a new bank account", () => {
      const results = runInvoiceChecks(
        context({
          supplier: { cnpj: SUPPLIER, isNew: false, lastPaidAccount: last },
          payeeAccount: { bank: "260", agency: "0001", account: "99999-1" },
        }),
      );
      expect(find(results, "bank_details_changed")).toMatchObject({
        passed: false,
        severity: "review",
      });
    });
  });

  describe("extraction confidence", () => {
    it("uses per-field thresholds and the default for the rest", () => {
      const results = runInvoiceChecks(
        context({
          extraction: {
            fields: [
              { name: "amount", confidence: 0.97 },
              { name: "cnpj", confidence: 0.99 },
              { name: "description", confidence: 0.6 },
            ],
            thresholds: { amount: 0.98, cnpj: 0.98 },
            defaultThreshold: 0.5,
          },
        }),
      );
      expect(find(results, "low_confidence_field")).toMatchObject({
        passed: false,
        reason: "Low confidence: amount",
      });
    });

    it("treats NaN confidence as low", () => {
      const results = runInvoiceChecks(
        context({
          extraction: {
            fields: [{ name: "x", confidence: Number.NaN }],
            thresholds: {},
            defaultThreshold: 0.5,
          },
        }),
      );
      expect(find(results, "low_confidence_field")?.passed).toBe(false);
    });

    it("passes when every field is confident", () => {
      const results = runInvoiceChecks(
        context({
          extraction: {
            fields: [{ name: "x", confidence: 1 }],
            thresholds: {},
            defaultThreshold: 0.5,
          },
        }),
      );
      expect(find(results, "low_confidence_field")?.passed).toBe(true);
    });
  });
});
