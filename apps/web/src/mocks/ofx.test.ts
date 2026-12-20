import { describe, expect, it } from "vitest";
import { buildSampleOfx, parseOfx, reconcile } from "./ofx";

const invoice = (id: string, totalCentavos: number, paidAt: string | null) => ({
  id,
  status: "paid" as const,
  supplierName: "Fornecedor",
  supplierCnpj: "11222333000181",
  number: id,
  totalCentavos,
  dueDate: null,
  receivedAt: "2026-12-10T10:00:00Z",
  flags: [],
  paidAt,
});

describe("parseOfx", () => {
  it("reads debits from an SGML statement and ignores credits", () => {
    const ofx = `<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261218120000<TRNAMT>-1150.00<FITID>a1<MEMO>PIX ENVIADO ACME</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261218<TRNAMT>500.00<FITID>a2<MEMO>RECEBIDO</STMTTRN></OFX>`;
    expect(parseOfx(ofx)).toEqual([
      { id: "a1", date: "2026-12-18", description: "PIX ENVIADO ACME", amountCentavos: 115000 },
    ]);
  });

  it("round-trips the sample statement it generates", () => {
    const ofx = buildSampleOfx([
      { number: "1", supplierName: "Acme", totalCentavos: 4207, paidAt: "2026-12-15T13:00:00Z" },
    ]);
    expect(parseOfx(ofx)[0]).toMatchObject({ date: "2026-12-15", amountCentavos: 4207 });
  });

  it("returns nothing for garbage", () => {
    expect(parseOfx("not an ofx file")).toEqual([]);
  });
});

describe("reconcile", () => {
  const line = { id: "l1", date: "2026-12-15", description: "PIX", amountCentavos: 5000 };

  it("matches one invoice with the same amount paid within three days", () => {
    const result = reconcile([line], [invoice("a", 5000, "2026-12-14T13:00:00Z")]);
    expect(result.matched).toHaveLength(1);
  });

  it("flags two equal candidates as ambiguous instead of guessing", () => {
    const result = reconcile(
      [line],
      [invoice("a", 5000, "2026-12-14T13:00:00Z"), invoice("b", 5000, "2026-12-15T13:00:00Z")],
    );
    expect(result.ambiguous[0]?.candidates).toHaveLength(2);
  });

  it("leaves a line unmatched when the payment is too far from the bank date", () => {
    const result = reconcile([line], [invoice("a", 5000, "2026-12-01T13:00:00Z")]);
    expect(result.unmatched).toEqual([line]);
  });
});
