import { describe, expect, it } from "vitest";
import { DedupeKeyError, invoiceDedupeKey, normalizeDocumentNumber } from "./dedupe.js";
import { centavos } from "./money.js";

const CHAVE = "35261211222333000181550010000012341123456784";

describe("invoiceDedupeKey", () => {
  it("uses the chave de acesso for NF-e", () => {
    expect(invoiceDedupeKey({ kind: "nfe", chaveAcesso: `NFe${CHAVE}` })).toBe(`nfe:${CHAVE}`);
  });

  it("refuses an NF-e with a broken chave", () => {
    expect(() => invoiceDedupeKey({ kind: "nfe", chaveAcesso: CHAVE.slice(0, 43) + "0" })).toThrow(
      DedupeKeyError,
    );
  });

  it("gives the same key to the same bill typed in different ways", () => {
    const a = invoiceDedupeKey({
      kind: "other",
      supplierCnpj: "11.222.333/0001-81",
      number: "NF 000123",
      series: "1",
      amount: centavos(115_000),
    });
    const b = invoiceDedupeKey({
      kind: "other",
      supplierCnpj: "11222333000181",
      number: "nf-123",
      series: "001",
      amount: centavos(115_000),
    });
    expect(a).toBe(b);
    expect(a).toBe("doc:11222333000181:123:1:115000");
  });

  it("separates bills that differ in amount, series or supplier", () => {
    const base = {
      kind: "other" as const,
      supplierCnpj: "11222333000181",
      number: "123",
      amount: centavos(100),
    };
    const keys = new Set([
      invoiceDedupeKey(base),
      invoiceDedupeKey({ ...base, amount: centavos(101) }),
      invoiceDedupeKey({ ...base, series: "2" }),
      invoiceDedupeKey({ ...base, supplierCnpj: "45.997.418/0001-53" }),
    ]);
    expect(keys.size).toBe(4);
  });

  it.each([
    ["an invalid CNPJ", { supplierCnpj: "11222333000180", number: "1" }],
    ["an empty number", { supplierCnpj: "11222333000181", number: "  " }],
    ["a number made only of punctuation", { supplierCnpj: "11222333000181", number: "--/" }],
  ])("refuses %s", (_reason, fields) => {
    expect(() => invoiceDedupeKey({ kind: "other", amount: centavos(1), ...fields })).toThrow(
      DedupeKeyError,
    );
  });

  it("cannot be confused by colons injected in the number", () => {
    const key = invoiceDedupeKey({
      kind: "other",
      supplierCnpj: "11222333000181",
      number: "1:2:3",
      amount: centavos(1),
    });
    expect(key.split(":")).toHaveLength(5);
  });
});

describe("normalizeDocumentNumber", () => {
  it.each([
    ["000123", "123"],
    ["NF-e 0042", "42"],
    ["Nº 7", "7"],
    ["NFS-e 2026/15", "202615"],
    ["0", "0"],
    ["000", "0"],
    ["a-12", "A12"],
    ["NFX1", "NFX1"],
  ])("normalizes %j to %j", (input, expected) => {
    expect(normalizeDocumentNumber(input)).toBe(expected);
  });
});
