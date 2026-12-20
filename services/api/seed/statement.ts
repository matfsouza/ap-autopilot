import { invoices, payments, withTenant, type Database } from "@ap/db";
import { formatCnpj, toLocalDate, type LocalDate } from "@ap/domain";
import { eq } from "drizzle-orm";

const amount = (centavos: number) =>
  `-${Math.trunc(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;

/** The bank's side of every payment made so far, plus the monthly fee. */
export async function bankStatementFor(
  db: Database,
  tenantId: string,
  feeOn: LocalDate,
): Promise<string> {
  const paid = await withTenant(db, tenantId, (tx) =>
    tx
      .select({
        amount: payments.amountCentavos,
        paidAt: payments.paidAt,
        name: invoices.supplierName,
        cnpj: invoices.supplierCnpj,
      })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(eq(payments.status, "paid")),
  );
  const lines = paid.flatMap((p, i) =>
    p.paidAt === null
      ? []
      : [
          {
            fitId: `SEED-${String(i + 1).padStart(5, "0")}`,
            date: toLocalDate(p.paidAt),
            amount: amount(p.amount),
            memo: `PIX ENVIADO ${p.name.toUpperCase()} ${formatCnpj(p.cnpj)}`,
          },
        ],
  );
  lines.push({
    fitId: "SEED-TARIFA",
    date: feeOn,
    amount: "-34.90",
    memo: "TARIFA PACOTE SERVICOS",
  });
  const body = lines
    .map(
      (l) =>
        `<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>${l.date.replaceAll("-", "")}120000[-3:BRT]\n<TRNAMT>${l.amount}\n<FITID>${l.fitId}\n<MEMO>${l.memo.replace(/[<>&]/g, " ")}\n</STMTTRN>`,
    )
    .join("\n");
  return `OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nCHARSET:1252\n\n<OFX>\n<BANKMSGSRSV1><STMTTRNRS><STMTRS>\n<CURDEF>BRL\n<BANKTRANLIST>\n${body}\n</BANKTRANLIST>\n</STMTRS></STMTTRNRS></BANKMSGSRSV1>\n</OFX>\n`;
}
