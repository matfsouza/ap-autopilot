import {
  appendAudit,
  bankStatements,
  bankTransactions,
  invoices,
  payments,
  reconciliations,
  withTenant,
  type Database,
  type Tx,
} from "@ap/db";
import {
  OfxParseError,
  parseOfx,
  reconcile,
  toLocalDate,
  type BankTransaction,
  type PaymentRecord,
} from "@ap/domain";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { invoiceSummaries } from "../invoices/queries.js";
import { unprocessable } from "../problem.js";
import type { InvoiceWorkflowGateway } from "../workflows/gateway.js";
import { groupByLine } from "./grouping.js";
import { buildSampleStatement } from "./sample-statement.js";
import type { Reconciliation, ReconciliationResult, StatementLine } from "./schemas.js";

export const DATE_WINDOW_DAYS = 3;

interface Upload {
  tenantId: string;
  userId: string;
  fileName: string;
  text: string;
}

interface OpenPayment extends PaymentRecord {
  invoiceId: string;
  workflowId: string;
}

function describe(tx: BankTransaction): string {
  return [tx.name, tx.memo].filter((part) => part !== undefined && part !== "").join(" · ");
}

async function openPayments(tx: Tx): Promise<OpenPayment[]> {
  const rows = await tx
    .select({
      id: payments.id,
      amount: payments.amountCentavos,
      paidAt: payments.paidAt,
      invoiceId: invoices.id,
      workflowId: invoices.workflowId,
      payeeName: invoices.supplierName,
      payeeCnpj: invoices.supplierCnpj,
    })
    .from(payments)
    .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
    .leftJoin(reconciliations, eq(reconciliations.paymentId, payments.id))
    .where(and(eq(payments.status, "paid"), isNull(reconciliations.id)));
  return rows.flatMap((row) =>
    row.paidAt === null
      ? []
      : [
          {
            id: row.id,
            amount: row.amount as PaymentRecord["amount"],
            paidOn: toLocalDate(row.paidAt),
            invoiceId: row.invoiceId,
            workflowId: row.workflowId,
            ...(row.payeeName ? { payeeName: row.payeeName } : {}),
            ...(row.payeeCnpj ? { payeeCnpj: row.payeeCnpj } : {}),
          },
        ],
  );
}

export class ReconciliationService {
  constructor(
    private readonly db: Database,
    private readonly workflows: InvoiceWorkflowGateway,
    private readonly now: () => Date,
    private readonly log: FastifyBaseLogger,
  ) {}

  async importStatement(upload: Upload): Promise<ReconciliationResult> {
    let parsed: BankTransaction[];
    try {
      parsed = parseOfx(upload.text);
    } catch (error) {
      if (error instanceof OfxParseError) throw unprocessable(error.message);
      throw error;
    }
    if (!parsed.some((t) => t.direction === "debit")) {
      throw unprocessable("The statement has no debits to match against payments");
    }

    const { result, signals } = await withTenant(this.db, upload.tenantId, async (tx) => {
      const [statement] = await tx
        .insert(bankStatements)
        .values({ tenantId: upload.tenantId, fileName: upload.fileName, uploadedBy: upload.userId })
        .returning({ id: bankStatements.id });
      if (!statement) throw new Error("bank statement insert returned nothing");

      const inserted = await tx
        .insert(bankTransactions)
        .values(
          parsed.map((t) => ({
            tenantId: upload.tenantId,
            bankStatementId: statement.id,
            fitId: t.fitId,
            postedAt: t.postedOn,
            amountCentavos: t.direction === "debit" ? -t.amount : t.amount,
            memo: describe(t),
          })),
        )
        .onConflictDoNothing({ target: [bankTransactions.tenantId, bankTransactions.fitId] })
        .returning({ id: bankTransactions.id, fitId: bankTransactions.fitId });

      const idByFit = new Map(inserted.map((row) => [row.fitId, row.id]));
      const fresh = parsed.filter((t) => idByFit.has(t.fitId));
      const open = await openPayments(tx);
      const groups = groupByLine(reconcile(open, fresh, { dateWindowDays: DATE_WINDOW_DAYS }));

      const paymentById = new Map(open.map((p) => [p.id, p]));
      const summaries = await invoiceSummaries(
        tx,
        open.map((p) => p.invoiceId),
      );
      const lineOf = (fitId: string): StatementLine => {
        const t = fresh.find((candidate) => candidate.fitId === fitId);
        const id = idByFit.get(fitId);
        if (!t || !id) throw new Error(`unknown transaction ${fitId}`);
        return { id, date: t.postedOn, description: describe(t), amountCentavos: t.amount };
      };
      const summaryOf = (paymentId: string) => {
        const payment = paymentById.get(paymentId);
        const summary = payment && summaries.get(payment.invoiceId);
        if (!summary) throw new Error(`no invoice for payment ${paymentId}`);
        return summary;
      };

      const matched = groups.matched.map((m) => ({
        line: lineOf(m.fitId),
        invoice: summaryOf(m.paymentId),
        evidence: m.evidence,
        paymentId: m.paymentId,
      }));
      if (matched.length > 0) {
        await tx.insert(reconciliations).values(
          matched.map((m) => ({
            tenantId: upload.tenantId,
            paymentId: m.paymentId,
            bankTransactionId: m.line.id,
          })),
        );
      }
      const ambiguous = groups.ambiguous.map((a) => ({
        line: lineOf(a.fitId),
        candidates: a.paymentIds.map(summaryOf),
      }));
      const unmatched = groups.unmatched.map(lineOf);
      const skipped = parsed.length - fresh.length;

      await tx
        .update(bankStatements)
        .set({
          matchedCount: matched.length,
          unmatchedCount: unmatched.length,
          ambiguousCount: ambiguous.length,
          skippedCount: skipped,
        })
        .where(eq(bankStatements.id, statement.id));
      await appendAudit(tx, {
        tenantId: upload.tenantId,
        type: "bank_statement.imported",
        actor: upload.userId,
        occurredAt: this.now(),
        payload: {
          summary: `Extrato importado: ${matched.length} conciliados, ${ambiguous.length} ambíguos`,
          statementId: statement.id,
          matched: matched.length,
          ambiguous: ambiguous.length,
          unmatched: unmatched.length,
          skipped,
        },
      });

      return {
        result: {
          statementId: statement.id,
          matched: matched.map(({ line, invoice, evidence }) => ({ line, invoice, evidence })),
          unmatched,
          ambiguous,
          skipped,
        },
        signals: matched.map((m) => ({
          workflowId: paymentById.get(m.paymentId)?.workflowId ?? "",
          bankTransactionId: m.line.id,
        })),
      };
    });

    // After commit: the reconciliation row is the record; the workflow
    // signal only moves the invoice to its final status.
    for (const signal of signals) {
      await this.workflows
        .reconciled(signal.workflowId, signal.bankTransactionId)
        .catch((error: unknown) =>
          this.log.error({ err: error, workflowId: signal.workflowId }, "reconciled signal failed"),
        );
    }
    return result;
  }

  async sampleStatement(tenantId: string): Promise<string> {
    const open = await withTenant(this.db, tenantId, openPayments);
    const paid = open.slice(0, 12).map((p) => ({
      amountCentavos: p.amount,
      paidOn: p.paidOn,
      payeeName: p.payeeName ?? "",
      payeeCnpj: p.payeeCnpj ?? "",
    }));
    return buildSampleStatement(paid, toLocalDate(this.now()));
  }

  async history(tenantId: string, limit: number): Promise<Reconciliation[]> {
    const rows = await withTenant(this.db, tenantId, (tx) =>
      tx
        .select()
        .from(bankStatements)
        .orderBy(desc(bankStatements.createdAt), desc(bankStatements.id))
        .limit(limit),
    );
    return rows.map((row) => ({
      id: row.id,
      uploadedAt: row.createdAt.toISOString(),
      fileName: row.fileName,
      matched: row.matchedCount,
      unmatched: row.unmatchedCount,
      ambiguous: row.ambiguousCount,
      skipped: row.skippedCount,
    }));
  }
}
