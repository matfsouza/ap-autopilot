import type { InvoiceSummary, ReconciliationResult, StatementLine } from "@/api/types";

const tag = (block: string, name: string) =>
  new RegExp(`<${name}>([^<\\r\\n]+)`, "i").exec(block)?.[1]?.trim() ?? "";

/** Reads STMTTRN blocks from an OFX 1.x (SGML) or 2.x (XML) statement. Debits only. */
export function parseOfx(text: string): StatementLine[] {
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  return blocks
    .map((block, index) => {
      const amount = tag(block, "TRNAMT").replace(",", ".");
      const [whole = "0", fraction = ""] = amount.replace("-", "").split(".");
      const centavos = Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
      const posted = tag(block, "DTPOSTED");
      return {
        id: tag(block, "FITID") || `line_${index + 1}`,
        date: `${posted.slice(0, 4)}-${posted.slice(4, 6)}-${posted.slice(6, 8)}`,
        description: tag(block, "MEMO") || tag(block, "NAME") || "Sem descrição",
        amountCentavos: amount.startsWith("-") ? centavos : -centavos,
      };
    })
    .filter((line) => line.amountCentavos > 0 && /^\d{4}-\d{2}-\d{2}$/.test(line.date));
}

const DAY = 86_400_000;

/** Exact amount, paid within three days of the bank date. More than one hit is ambiguous. */
export function reconcile(
  lines: StatementLine[],
  candidates: (InvoiceSummary & { paidAt: string | null })[],
): ReconciliationResult {
  const used = new Set<string>();
  const result: ReconciliationResult = { matched: [], unmatched: [], ambiguous: [] };
  for (const line of lines) {
    const lineMs = Date.parse(`${line.date}T12:00:00Z`);
    const hits = candidates.filter(
      (invoice) =>
        !used.has(invoice.id) &&
        invoice.totalCentavos === line.amountCentavos &&
        invoice.paidAt !== null &&
        Math.abs(Date.parse(invoice.paidAt) - lineMs) <= 3 * DAY,
    );
    const [only] = hits;
    if (hits.length === 1 && only) {
      used.add(only.id);
      result.matched.push({ line, invoice: only });
    } else if (hits.length > 1) {
      result.ambiguous.push({ line, candidates: hits });
    } else {
      result.unmatched.push(line);
    }
  }
  return result;
}

export function buildSampleOfx(
  paid: { number: string; supplierName: string; totalCentavos: number; paidAt: string }[],
): string {
  const money = (centavos: number) =>
    `-${Math.trunc(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
  const lines = paid.map((invoice, index) => {
    const date = invoice.paidAt.slice(0, 10).replaceAll("-", "");
    return `<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>${date}120000[-3:BRT]
<TRNAMT>${money(invoice.totalCentavos)}
<FITID>${date}${String(index + 1).padStart(4, "0")}
<MEMO>PIX ENVIADO ${invoice.supplierName.toUpperCase().slice(0, 28)}
</STMTTRN>`;
  });
  const today = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  lines.push(`<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>${today}090000[-3:BRT]
<TRNAMT>-89.90
<FITID>${today}9001
<MEMO>TARIFA PACOTE SERVICOS
</STMTTRN>`);
  return `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>0341
<ACCTID>00000-0
</BANKACCTFROM>
<BANKTRANLIST>
${lines.join("\n")}
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>
`;
}
