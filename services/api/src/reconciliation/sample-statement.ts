import { addDays, formatCnpj, type LocalDate } from "@ap/domain";

export interface SamplePayment {
  amountCentavos: number;
  paidOn: LocalDate;
  payeeName: string;
  payeeCnpj: string;
}

const ofxDate = (date: LocalDate) => `${date.replaceAll("-", "")}120000[-3:BRT]`;
const ofxAmount = (centavos: number) =>
  `${centavos < 0 ? "-" : ""}${Math.trunc(Math.abs(centavos) / 100)}.${String(Math.abs(centavos) % 100).padStart(2, "0")}`;
const safe = (text: string) => text.replace(/[<>&]/g, " ").slice(0, 60);

/**
 * A statement built from the tenant's own open payments so a demo run shows
 * all three outcomes: identified debits match, the first payment shows up
 * twice with no payee in the memo (ambiguous), and a bank fee matches nothing.
 */
export function buildSampleStatement(paid: readonly SamplePayment[], today: LocalDate): string {
  const lines = paid.map((p, i) => ({
    fitId: `DEMO-${String(i + 1).padStart(5, "0")}`,
    amount: -p.amountCentavos,
    postedOn: i === 0 ? p.paidOn : addDays(p.paidOn, i % 2),
    memo:
      i === 0
        ? "PIX ENVIADO"
        : `PIX ENVIADO ${safe(p.payeeName).toUpperCase()} ${formatCnpj(p.payeeCnpj)}`,
  }));
  const first = paid[0];
  if (first) {
    lines.push({
      fitId: "DEMO-DUP01",
      amount: -first.amountCentavos,
      postedOn: first.paidOn,
      memo: "PIX ENVIADO SEM IDENTIFICACAO",
    });
  }
  lines.push({
    fitId: "DEMO-TAR01",
    amount: -3_490,
    postedOn: today,
    memo: "TARIFA PACOTE SERVICOS",
  });

  const transactions = lines
    .map(
      (l) =>
        `<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>${ofxDate(l.postedOn)}\n<TRNAMT>${ofxAmount(l.amount)}\n<FITID>${l.fitId}\n<MEMO>${l.memo}\n</STMTTRN>`,
    )
    .join("\n");
  return [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "SECURITY:NONE",
    "ENCODING:USASCII",
    "CHARSET:1252",
    "COMPRESSION:NONE",
    "OLDFILEUID:NONE",
    "NEWFILEUID:NONE",
    "",
    "<OFX>",
    "<BANKMSGSRSV1><STMTTRNRS><STMTRS>",
    "<CURDEF>BRL",
    "<BANKACCTFROM>\n<BANKID>0341\n<ACCTID>12345-6\n<ACCTTYPE>CHECKING\n</BANKACCTFROM>",
    "<BANKTRANLIST>",
    transactions,
    "</BANKTRANLIST>",
    "</STMTRS></STMTTRNRS></BANKMSGSRSV1>",
    "</OFX>",
    "",
  ].join("\n");
}
