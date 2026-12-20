import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_OFX_CHARS, OfxParseError, parseOfx, parseOfxStatement } from "./ofx.js";

const fixture = (name: string): string =>
  readFileSync(new URL(`../test/fixtures/ofx/${name}`, import.meta.url), "utf8");

function wrap(transactions: string): string {
  return `<OFX><BANKTRANLIST>${transactions}</BANKTRANLIST></OFX>`;
}

describe("parseOfxStatement", () => {
  it("reads an OFX 1.x (SGML) statement with open leaf tags", () => {
    const statement = parseOfxStatement(fixture("extrato-v1.ofx"));
    expect(statement).toMatchObject({ bankId: "0341", accountId: "12345-6", currency: "BRL" });
    expect(statement.transactions).toEqual([
      {
        fitId: "2026121500001",
        type: "DEBIT",
        direction: "debit",
        amount: 115_000,
        postedOn: "2026-12-15",
        memo: "PIX ENVIADO PAPELARIA FICTICIA 11222333000181",
        checkNumber: "000001",
      },
      expect.objectContaining({ fitId: "2026121600002", amount: 8_990, name: "PAG BOLETO" }),
      expect.objectContaining({
        direction: "credit",
        amount: 500_000,
        memo: "TED RECEBIDA CLIENTE DE TESTE & CIA",
      }),
    ]);
  });

  it("reads an OFX 2.x (XML) statement and drops repeated FITIDs", () => {
    const statement = parseOfxStatement(fixture("extrato-v2.ofx"));
    expect(statement.bankId).toBe("0260");
    expect(statement.transactions.map((tx) => tx.fitId)).toEqual(["NU-0001", "NU-0002"]);
    expect(statement.transactions[0]).toMatchObject({
      type: "PAYMENT",
      amount: 230_050,
      postedOn: "2026-12-18",
      name: "Transporte Exemplo Ltda",
    });
  });

  it("returns an empty list for a statement without transactions", () => {
    expect(parseOfx("<OFX></OFX>")).toEqual([]);
  });

  it("numbers transactions that have no FITID and defaults the type", () => {
    const [tx] = parseOfx(wrap("<STMTTRN><DTPOSTED>20261201<TRNAMT>+10</STMTTRN>"));
    expect(tx).toMatchObject({ fitId: "#1", type: "OTHER", direction: "credit", amount: 1_000 });
  });

  it.each([
    ["a missing amount", "<STMTTRN><DTPOSTED>20261201<FITID>1</STMTTRN>"],
    ["a missing date", "<STMTTRN><TRNAMT>-1.00<FITID>1</STMTTRN>"],
    ["a float in scientific notation", "<STMTTRN><DTPOSTED>20261201<TRNAMT>-1e5<FITID>1</STMTTRN>"],
    [
      "an amount with three decimals",
      "<STMTTRN><DTPOSTED>20261201<TRNAMT>-1.005<FITID>1</STMTTRN>",
    ],
    ["an impossible date", "<STMTTRN><DTPOSTED>20260231<TRNAMT>-1.00<FITID>1</STMTTRN>"],
    ["a date that is not a date", "<STMTTRN><DTPOSTED>ontem<TRNAMT>-1.00<FITID>1</STMTTRN>"],
  ])("refuses %s", (_reason, block) => {
    expect(() => parseOfx(wrap(block))).toThrow(OfxParseError);
  });

  it("refuses files that are not OFX, too large or with a DOCTYPE", () => {
    expect(() => parseOfx("date,amount\n2026-12-01,-10")).toThrow(OfxParseError);
    expect(() => parseOfx(`<OFX>${" ".repeat(MAX_OFX_CHARS)}</OFX>`)).toThrow(OfxParseError);
    expect(() =>
      parseOfx('<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><OFX>&e;</OFX>'),
    ).toThrow(OfxParseError);
  });

  it("does not let markup in a memo leak into other fields", () => {
    const [tx] = parseOfx(
      wrap("<STMTTRN><DTPOSTED>20261201<TRNAMT>-1.00<FITID>1<MEMO>&lt;TRNAMT&gt;-999.00</STMTTRN>"),
    );
    expect(tx).toMatchObject({ amount: 100, memo: "<TRNAMT>-999.00" });
  });
});
