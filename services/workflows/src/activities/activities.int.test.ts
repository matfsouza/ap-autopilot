import { createTestDatabase, type TestDatabase } from "@ap/db/testing";
import {
  approvals,
  checkResults,
  invoices,
  payments,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
  goodsReceipts,
  goodsReceiptItems,
  withTenant,
} from "@ap/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildNfeXml } from "../../../../packages/domain/test/support/nfe-builder.js";
import { signNfeXml } from "../../../../packages/domain/test/support/nfe-signer.js";
import { buildLinhaDigitavel } from "../../../../packages/domain/test/support/boleto-builder.js";
import { makeDeps, seedTenant, storeInvoice } from "../test/fixtures.js";
import { recordApproval } from "./approval.js";
import { extract } from "./extract.js";
import { executePayment, schedulePayment } from "./payment.js";
import { validate } from "./validate.js";

let db: TestDatabase;
let t: Awaited<ReturnType<typeof seedTenant>>;
let ctx: ReturnType<typeof makeDeps>;

beforeAll(async () => {
  db = await createTestDatabase();
  t = await seedTenant(db);
  ctx = makeDeps(db);
});

afterAll(() => db.drop());

const nfe = (fixture: Parameters<typeof buildNfeXml>[0] = {}) =>
  Buffer.from(signNfeXml(buildNfeXml(fixture)));

async function processXml(fixture: Parameters<typeof buildNfeXml>[0] = {}, signed = true) {
  const doc = signed ? nfe(fixture) : Buffer.from(buildNfeXml(fixture));
  const input = await storeInvoice(ctx.deps, t.tenantId, t.analyst.id, doc, "nfe_xml");
  await extract(ctx.deps, input);
  return { input, decision: await validate(ctx.deps, input) };
}

const statusOf = async (id: string) =>
  (
    await withTenant(db.db, t.tenantId, (tx) =>
      tx.select().from(invoices).where(eq(invoices.id, id)),
    )
  )[0]?.status;

const failedCodes = async (id: string) =>
  (
    await withTenant(db.db, t.tenantId, (tx) =>
      tx.select().from(checkResults).where(eq(checkResults.invoiceId, id)),
    )
  )
    .filter((c) => !c.passed)
    .map((c) => c.code)
    .sort();

describe("extract + validate", () => {
  it("reads a signed NF-e and sends a new supplier to approval", async () => {
    const { input, decision } = await processXml({ number: "100" });
    expect(decision).toBe("pending_approval");
    expect(await statusOf(input.invoiceId)).toBe("pending_approval");
    expect(await failedCodes(input.invoiceId)).toEqual(["new_supplier"]);
  });

  it("blocks an NF-e whose signature does not verify", async () => {
    const { input, decision } = await processXml({ number: "101" }, false);
    expect(decision).toBe("block");
    expect(await failedCodes(input.invoiceId)).toContain("nfe_signature_invalid");
  });

  it("blocks the second copy of the same NF-e as a duplicate", async () => {
    await processXml({ number: "102" });
    const copy = nfe({ number: "102" });
    const input = await storeInvoice(
      ctx.deps,
      t.tenantId,
      t.analyst.id,
      Buffer.concat([copy, Buffer.from(" ")]),
      "nfe_xml",
    );
    await extract(ctx.deps, input);
    expect(await validate(ctx.deps, input)).toBe("block");
    expect(await failedCodes(input.invoiceId)).toContain("duplicate");
  });

  it("blocks a PDF whose boleto pays someone other than the supplier", async () => {
    ctx.extractor.next = {
      fields: [
        {
          name: "supplier_cnpj",
          value: "11222333000181",
          confidence: 0.99,
          evidence: "CNPJ",
          source: "llm",
        },
        {
          name: "invoice_number",
          value: "9001",
          confidence: 0.99,
          evidence: "Nº 9001",
          source: "llm",
        },
        {
          name: "total_centavos",
          value: 115_000,
          confidence: 0.99,
          evidence: "R$ 1.150,00",
          source: "llm",
        },
        {
          name: "linha_digitavel",
          value: buildLinhaDigitavel({ amount: 115_000 }),
          confidence: 0.99,
          evidence: "",
          source: "llm",
        },
        {
          name: "beneficiary_cnpj",
          value: "45997418000153",
          confidence: 0.99,
          evidence: "Beneficiário",
          source: "llm",
        },
      ],
      items: [],
      costMicroUsd: 1200,
    };
    const input = await storeInvoice(
      ctx.deps,
      t.tenantId,
      t.analyst.id,
      Buffer.from("%PDF-1.7 boleto"),
      "llm",
    );
    await extract(ctx.deps, input);
    const decision = await validate(ctx.deps, input);
    expect(await failedCodes(input.invoiceId)).toContain("boleto_beneficiary_mismatch");
    expect(decision).toBe("block");
  });

  it("sends low-confidence LLM fields to review", async () => {
    ctx.extractor.next = {
      fields: [
        {
          name: "supplier_cnpj",
          value: "11222333000181",
          confidence: 0.99,
          evidence: "",
          source: "llm",
        },
        { name: "invoice_number", value: "9002", confidence: 0.99, evidence: "", source: "llm" },
        {
          name: "total_centavos",
          value: 99_000,
          confidence: 0.4,
          evidence: "smudged",
          source: "llm",
        },
      ],
      items: [],
      costMicroUsd: 0,
    };
    const input = await storeInvoice(
      ctx.deps,
      t.tenantId,
      t.analyst.id,
      Buffer.from("%PDF-1.7 blurry"),
      "llm",
    );
    await extract(ctx.deps, input);
    expect(await validate(ctx.deps, input)).toBe("needs_review");
    expect(await statusOf(input.invoiceId)).toBe("needs_review");
  });

  it("flags a quantity above what was received in the three-way match", async () => {
    const [supplier] = await withTenant(db.db, t.tenantId, (tx) =>
      tx
        .insert(suppliers)
        .values({ tenantId: t.tenantId, cnpj: "11444777000161", name: "Toner SA" })
        .returning(),
    );
    if (!supplier) throw new Error("supplier");
    await withTenant(db.db, t.tenantId, async (tx) => {
      const [po] = await tx
        .insert(purchaseOrders)
        .values({
          tenantId: t.tenantId,
          supplierId: supplier.id,
          number: "PO-1",
          totalCentavos: 115_000,
        })
        .returning();
      if (!po) throw new Error("po");
      await tx.insert(purchaseOrderItems).values([
        {
          tenantId: t.tenantId,
          purchaseOrderId: po.id,
          line: 1,
          code: "PAP-A4",
          description: "Papel",
          quantity: 10,
          unitPriceCentavos: 2_500,
        },
        {
          tenantId: t.tenantId,
          purchaseOrderId: po.id,
          line: 2,
          code: "TON-85A",
          description: "Toner",
          quantity: 2,
          unitPriceCentavos: 45_000,
        },
      ]);
      const [gr] = await tx
        .insert(goodsReceipts)
        .values({ tenantId: t.tenantId, purchaseOrderId: po.id })
        .returning();
      if (!gr) throw new Error("gr");
      await tx.insert(goodsReceiptItems).values([
        { tenantId: t.tenantId, goodsReceiptId: gr.id, line: 1, quantity: 10 },
        { tenantId: t.tenantId, goodsReceiptId: gr.id, line: 2, quantity: 1 },
      ]);
    });
    const { input } = await processXml({ number: "103", issuerCnpj: "11444777000161" });
    expect(await failedCodes(input.invoiceId)).toEqual(["new_supplier", "quantity_mismatch"]);
  });
});

describe("approvals", () => {
  async function pending(total: string, number: string) {
    const { input } = await processXml({
      number,
      invoiceTotal: total,
      items: [{ code: "X", description: "Servico", quantity: "1.0000", total }],
      duplicates: [{ number: "001", dueDate: "2027-01-15", amount: total }],
    });
    expect(await statusOf(input.invoiceId)).toBe("pending_approval");
    return input;
  }

  it("never lets the person who registered an invoice approve it", async () => {
    const input = await pending("1150.00", "200");
    const outcome = await recordApproval(ctx.deps, input, {
      action: "approve",
      userId: t.analyst.id,
      comment: null,
    });
    expect(outcome).toEqual({ result: "denied", reason: "registered_by_approver" });
  });

  it("refuses an approval above the approver's limit", async () => {
    const input = await pending("60000.00", "201");
    const outcome = await recordApproval(ctx.deps, input, {
      action: "approve",
      userId: t.manager.id,
      comment: null,
    });
    expect(outcome).toEqual({ result: "denied", reason: "above_limit" });
    expect(await statusOf(input.invoiceId)).toBe("pending_approval");
  });

  it("approves within the limit", async () => {
    const input = await pending("1150.00", "202");
    const outcome = await recordApproval(ctx.deps, input, {
      action: "approve",
      userId: t.manager.id,
      comment: "ok",
    });
    expect(outcome).toEqual({ result: "approved" });
    expect(await statusOf(input.invoiceId)).toBe("approved");
  });

  it("needs two different people above the dual-approval threshold", async () => {
    const input = await pending("250000.00", "203");
    const first = await recordApproval(ctx.deps, input, {
      action: "approve",
      userId: t.director.id,
      comment: null,
    });
    const again = await recordApproval(ctx.deps, input, {
      action: "approve",
      userId: t.director.id,
      comment: null,
    });
    expect(first).toEqual({ result: "waiting_second_approval" });
    expect(again).toEqual({ result: "denied", reason: "already_approved" });
    const second = await recordApproval(ctx.deps, input, {
      action: "approve",
      userId: t.director2.id,
      comment: null,
    });
    expect(second).toEqual({ result: "approved" });
  });

  it("records a rejection with its comment", async () => {
    const input = await pending("1150.00", "204");
    await recordApproval(ctx.deps, input, {
      action: "reject",
      userId: t.manager.id,
      comment: "not ordered",
    });
    expect(await statusOf(input.invoiceId)).toBe("rejected");
    const rows = await withTenant(db.db, t.tenantId, (tx) =>
      tx.select().from(approvals).where(eq(approvals.invoiceId, input.invoiceId)),
    );
    expect(rows[0]).toMatchObject({ action: "reject", comment: "not ordered" });
  });
});

describe("payment", () => {
  it("schedules one payment however many times the activity runs", async () => {
    const { input } = await processXml({ number: "300" });
    await recordApproval(ctx.deps, input, {
      action: "approve",
      userId: t.manager.id,
      comment: null,
    });
    const results = await Promise.all(
      [1, 2, 3].map(() => schedulePayment(ctx.deps, input).catch((e: unknown) => e)),
    );
    const first = await schedulePayment(ctx.deps, input);
    const rows = await withTenant(db.db, t.tenantId, (tx) =>
      tx.select().from(payments).where(eq(payments.invoiceId, input.invoiceId)),
    );
    expect(rows).toHaveLength(1);
    expect(first.scheduledFor).toBe("2027-01-15");
    expect(first.waitMs).toBe(26 * 24 * 3600 * 1000);
    expect(
      results
        .filter((r) => !(r instanceof Error))
        .every((r) => (r as { paymentId: string }).paymentId === first.paymentId),
    ).toBe(true);

    await executePayment(ctx.deps, input, first.paymentId);
    await executePayment(ctx.deps, input, first.paymentId);
    expect(await statusOf(input.invoiceId)).toBe("paid");
  });
});
