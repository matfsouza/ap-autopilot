import { describe, expect, it } from "vitest";
import { seedInvoices, type MockInvoice } from "../data/seed";
import { SUPPLIERS } from "../data/suppliers";
import { invoiceFromRead, type ReadInvoice } from "./intake";
import { readNfe, toReadInvoice } from "./read-nfe";
import { buildSampleNfe } from "./sample-nfe";

const NOW = Date.parse("2026-12-21T15:00:00Z");
const seeded = seedInvoices(NOW);

function intake(read: ReadInvoice, invoices: readonly MockInvoice[] = seeded) {
  return invoiceFromRead(read, {
    id: "nf_test",
    fileName: "nota.xml",
    uploadedBy: "Ana Ribeiro",
    now: NOW,
    invoices,
  });
}

const sample = (kind: "known" | "new") => toReadInvoice(readNfe(buildSampleNfe(kind, NOW).xml));
const check = (invoice: MockInvoice, code: string) =>
  invoice.checks.find((candidate) => candidate.code === code);

describe("invoiceFromRead", () => {
  it("auto-approves the sample from a supplier already paid, under the limit", () => {
    const invoice = intake(sample("known"));
    expect(invoice).toMatchObject({
      supplierName: "Papelaria Ipiranga Comércio Ltda",
      totalCentavos: 199_590,
      dueDate: "2027-01-10",
      number: invoice.number,
      source: "nfe_xml",
      decision: "auto_approve",
      flags: [],
      preferredMethod: "pix",
    });
    expect(invoice.number).toMatch(/^000\.0\d\d\.\d{3}$/);
    expect(invoice.fields.find((field) => field.name === "totalCentavos")).toMatchObject({
      value: 199_590,
      confidence: 1,
      source: "xml",
    });
  });

  it("sends an unknown supplier above the manager limit to approval", () => {
    const invoice = intake(sample("new"));
    expect(check(invoice, "new_supplier")).toMatchObject({ passed: false, severity: "review" });
    expect(check(invoice, "new_supplier")?.reason).toMatch(/fora do cadastro/);
    expect(invoice.decision).toBe("pending_approval");
    expect(invoice.dueDate).toBe("2027-01-05");
    expect(invoice.preferredMethod).toBe("ted");
  });

  it("leaves the signature neutral instead of passing it", () => {
    const signature = check(intake(sample("known")), "nfe_signature_invalid");
    expect(signature).toMatchObject({ passed: false, severity: "info" });
  });

  it("blocks the same file sent twice", () => {
    const first = intake(sample("known"));
    const second = intake(sample("known"), [first, ...seeded]);
    expect(check(second, "duplicate")).toMatchObject({ passed: false, severity: "block" });
    expect(check(second, "duplicate")?.reason).toMatch(/mesma chave de acesso/);
    expect(second.decision).toBe("block");
  });

  it("catches the same issuer and number under another chave", () => {
    const first = intake(sample("known"));
    const read = sample("known");
    const other = { ...read, chaveAcesso: `${read.chaveAcesso.slice(0, 35)}99999999X` };
    expect(check(intake(other, [first]), "duplicate")?.reason).toMatch(/mesmo emitente/);
  });

  it("does not count a rejected invoice as a duplicate", () => {
    const first = { ...intake(sample("known")), status: "rejected" as const };
    expect(check(intake(sample("known"), [first]), "duplicate")?.passed).toBe(true);
  });

  it("blocks a chave whose check digit is wrong", () => {
    const read = sample("known");
    const digit = (Number(read.chaveAcesso[43]) + 1) % 10;
    const invoice = intake({ ...read, chaveAcesso: read.chaveAcesso.slice(0, 43) + digit });
    expect(check(invoice, "chave_acesso_invalid")).toMatchObject({
      passed: false,
      severity: "block",
    });
    expect(invoice.decision).toBe("block");
  });

  it("blocks a valid chave that belongs to another issuer", () => {
    const known = sample("known");
    const invoice = intake({ ...known, chaveAcesso: sample("new").chaveAcesso });
    expect(check(invoice, "chave_acesso_invalid")?.reason).toMatch(/CNPJ do emitente/);
  });

  it("fails a CNPJ with wrong check digits, which then no longer matches the chave", () => {
    const read = sample("known");
    const cnpj = read.issuer.cnpj;
    const wrong = cnpj.slice(0, 13) + String((Number(cnpj[13]) + 1) % 10);
    const invoice = intake({ ...read, issuer: { ...read.issuer, cnpj: wrong } });
    expect(check(invoice, "cnpj_invalid")?.passed).toBe(false);
    expect(invoice.decision).toBe("block");
  });

  it("flags a due date that has passed", () => {
    const read = sample("known");
    const invoice = intake({
      ...read,
      installments: [{ number: "001", dueDate: "2026-12-01", amountCentavos: 199_590 }],
    });
    expect(check(invoice, "due_date_past")).toMatchObject({ passed: false, severity: "review" });
    expect(invoice.decision).toBe("pending_approval");
  });

  it("has no due date and no due-date check without duplicatas", () => {
    const invoice = intake({ ...sample("known"), installments: [] });
    expect(invoice.dueDate).toBeNull();
    expect(check(invoice, "due_date_past")).toBeUndefined();
  });

  it("asks for a purchase order from a supplier that works with them", () => {
    const supplier = SUPPLIERS.find((candidate) => candidate.category === "Insumos");
    if (!supplier) throw new Error("no Insumos supplier");
    const read = sample("known");
    const invoice = intake({ ...read, issuer: { cnpj: supplier.cnpj, name: supplier.name } });
    expect(check(invoice, "po_missing")).toMatchObject({ passed: false, severity: "review" });
  });

  it("sends an amount above the auto-approval limit to approval even when clean", () => {
    const read = sample("known");
    const invoice = intake({ ...read, totalCentavos: 1_200_000 });
    expect(invoice.flags).toEqual([]);
    expect(invoice.decision).toBe("pending_approval");
  });
});
