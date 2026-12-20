import { createHash } from "node:crypto";
import { appendAudit, invoices, isUniqueViolation, withTenant, type Database } from "@ap/db";
import { invoiceDedupeKey, NfeParseError, parseNfeXml, type ParsedNfe } from "@ap/domain";
import { and, eq } from "drizzle-orm";
import type { BlobStore } from "../blobs/blob-store.js";
import { blobKey } from "../blobs/blob-store.js";
import { HttpProblem, unprocessable, unsupportedMediaType } from "../problem.js";
import { workflowIdFor, type InvoiceWorkflowGateway } from "../workflows/gateway.js";
import { MIME, sniffDocument } from "./sniff.js";

export interface Upload {
  tenantId: string;
  userId: string;
  fileName: string;
  data: Buffer;
  via: "upload" | "email";
}

export class DuplicateInvoiceError extends HttpProblem {
  constructor(readonly invoiceId: string) {
    super(
      409,
      "duplicate-invoice",
      "Invoice already received",
      `This document is already invoice ${invoiceId}`,
      {
        invoiceId,
      },
    );
  }
}

function parseNfe(data: Buffer): ParsedNfe {
  try {
    return parseNfeXml(data.toString("utf8"));
  } catch (error) {
    if (error instanceof NfeParseError) throw unprocessable(`Not a valid NF-e: ${error.message}`);
    throw error;
  }
}

export class InvoiceIntake {
  constructor(
    private readonly db: Database,
    private readonly blobs: BlobStore,
    private readonly workflows: InvoiceWorkflowGateway,
    private readonly now: () => Date,
  ) {}

  async receive(upload: Upload): Promise<{ id: string; status: "received" }> {
    const kind = sniffDocument(upload.data);
    if (!kind) throw unsupportedMediaType("Send an NF-e XML, a PDF, a PNG or a JPEG");

    const sha256 = createHash("sha256").update(upload.data).digest("hex");
    const nfe = kind === "xml" ? parseNfe(upload.data) : null;
    const dedupeKey = nfe
      ? invoiceDedupeKey({ kind: "nfe", chaveAcesso: nfe.chaveAcesso })
      : `sha256:${sha256}`;
    const workflowId = workflowIdFor(upload.tenantId, dedupeKey);
    const key = blobKey(upload.tenantId, sha256);

    await this.blobs.put(key, upload.data);

    let invoiceId: string;
    try {
      invoiceId = await withTenant(this.db, upload.tenantId, async (tx) => {
        const [row] = await tx
          .insert(invoices)
          .values({
            tenantId: upload.tenantId,
            dedupeKey,
            businessKey: nfe ? dedupeKey : null,
            source: nfe ? "nfe_xml" : "llm",
            supplierCnpj: nfe?.issuer.cnpj ?? "",
            supplierName: nfe?.issuer.name ?? "",
            number: nfe?.number ?? "",
            series: nfe?.series ?? null,
            issueDate: nfe?.issueDate ?? null,
            totalCentavos: nfe?.totals.invoice ?? 0,
            chaveAcesso: nfe?.chaveAcesso ?? null,
            documentKey: key,
            documentSha256: sha256,
            documentMime: MIME[kind],
            documentName: upload.fileName.slice(0, 200),
            uploadedBy: upload.userId,
            workflowId,
            receivedAt: this.now(),
          })
          .returning({ id: invoices.id });
        if (!row) throw new Error("invoice insert returned nothing");
        await appendAudit(tx, {
          tenantId: upload.tenantId,
          invoiceId: row.id,
          type: "invoice.received",
          actor: `user:${upload.userId}`,
          occurredAt: this.now(),
          payload: {
            summary: nfe
              ? `NF-e ${nfe.number} received via ${upload.via}`
              : `Document received via ${upload.via}`,
            documentSha256: sha256,
            mime: MIME[kind],
          },
        });
        return row.id;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await withTenant(this.db, upload.tenantId, (tx) =>
        tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(and(eq(invoices.tenantId, upload.tenantId), eq(invoices.dedupeKey, dedupeKey)))
          .limit(1),
      );
      const id = existing[0]?.id;
      if (!id) throw error;
      // Starting is idempotent, so a retry after a failed start heals the invoice.
      await this.workflows.start({ workflowId, tenantId: upload.tenantId, invoiceId: id });
      throw new DuplicateInvoiceError(id);
    }

    await this.workflows.start({ workflowId, tenantId: upload.tenantId, invoiceId });
    return { id: invoiceId, status: "received" };
  }
}
