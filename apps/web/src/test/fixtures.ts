import type { InvoiceDetail, Me } from "@/api/types";

export const people = {
  analyst: {
    id: "a",
    name: "Ana Ribeiro",
    email: "ana@demo.dev",
    role: "analyst",
    approvalLimitCentavos: 0,
  },
  manager: {
    id: "b",
    name: "Bruno Tavares",
    email: "bruno@demo.dev",
    role: "manager",
    approvalLimitCentavos: 5_000_000,
  },
  director: {
    id: "c",
    name: "Carla Menezes",
    email: "carla@demo.dev",
    role: "director",
    approvalLimitCentavos: 50_000_000,
  },
} satisfies Record<string, Me>;

export function invoiceDetail(overrides: Partial<InvoiceDetail> = {}): InvoiceDetail {
  return {
    id: "nf_1",
    status: "pending_approval",
    supplierName: "Metalúrgica Vale do Iguaçu Ltda",
    supplierCnpj: "11222333000181",
    number: "000.184.233",
    totalCentavos: 1_842_000,
    dueDate: "2027-01-05",
    receivedAt: "2026-12-20T10:00:00Z",
    flags: [],
    source: "nfe_xml",
    series: "1",
    issueDate: "2026-12-18",
    fields: [],
    items: [],
    checks: [
      {
        code: "boleto_beneficiary_mismatch",
        passed: true,
        severity: "info",
        reason: "Beneficiário confere",
      },
    ],
    decision: "pending_approval",
    purchaseOrder: null,
    approvals: [],
    payment: null,
    timeline: [],
    ...overrides,
  };
}
