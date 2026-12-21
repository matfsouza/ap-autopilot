import { isValidChaveAcesso } from "@ap/domain/chave-acesso";
import { isValidCnpj } from "@ap/domain/cnpj";
import { describe, expect, it } from "vitest";
import { NfeReadError, readNfe, toReadInvoice } from "./read-nfe";
import { buildSampleNfe, DEMO_BUYER, UNKNOWN_SUPPLIER } from "./sample-nfe";

const NOW = Date.parse("2026-12-21T15:00:00Z");
const known = buildSampleNfe("known", NOW);
const fresh = buildSampleNfe("new", NOW);

function readError(xml: string): NfeReadError {
  try {
    readNfe(xml);
  } catch (error) {
    expect(error).toBeInstanceOf(NfeReadError);
    return error as NfeReadError;
  }
  throw new Error("expected readNfe to throw");
}

describe("the sample NF-e", () => {
  it("has valid CNPJs and a chave with the right check digit", () => {
    const nfe = readNfe(known.xml);
    expect(isValidChaveAcesso(nfe.chaveAcesso)).toBe(true);
    expect(isValidCnpj(nfe.issuer.cnpj ?? "")).toBe(true);
    expect(nfe.recipient?.cnpj).toBe(DEMO_BUYER.cnpj);
    expect(isValidCnpj(DEMO_BUYER.cnpj)).toBe(true);
    expect(isValidCnpj(UNKNOWN_SUPPLIER.cnpj)).toBe(true);
    expect(known.fileName).toBe(`NFe${nfe.chaveAcesso}.xml`);
  });

  it("is the same file all day, so sending it twice is a duplicate", () => {
    expect(buildSampleNfe("known", NOW + 3_600_000).xml).toBe(known.xml);
    expect(buildSampleNfe("known", NOW + 86_400_000).xml).not.toBe(known.xml);
  });
});

describe("readNfe", () => {
  it("reads an nfeProc: header, parties, items, total and payment", () => {
    const read = toReadInvoice(readNfe(known.xml));
    expect(read).toMatchObject({
      reading: "nfe_xml",
      model: "55",
      series: "1",
      issueDate: "2026-12-20",
      issuer: { name: "Papelaria Ipiranga Comércio Ltda" },
      recipientCnpj: DEMO_BUYER.cnpj,
      totalCentavos: 199_590,
      installments: [{ number: "001", dueDate: "2027-01-10", amountCentavos: 199_590 }],
      paymentMethods: ["17"],
    });
    expect(read.items).toEqual([
      {
        description: "Papel sulfite A4 75g caixa com 10 resmas",
        quantity: 6,
        unitPriceCentavos: 21_490,
        totalCentavos: 128_940,
      },
      {
        description: "Toner compatível 85A",
        quantity: 4,
        unitPriceCentavos: 12_900,
        totalCentavos: 51_600,
      },
      {
        description: "Caneta esferográfica azul caixa com 50",
        quantity: 3,
        unitPriceCentavos: 6_350,
        totalCentavos: 19_050,
      },
    ]);
  });

  it("reads a bare NFe without the protocol wrapper, with two duplicatas", () => {
    const read = toReadInvoice(readNfe(fresh.xml));
    expect(read.issuer).toEqual({ cnpj: UNKNOWN_SUPPLIER.cnpj, name: UNKNOWN_SUPPLIER.name });
    expect(read.totalCentavos).toBe(6_384_000);
    expect(read.installments.map((dup) => dup.dueDate)).toEqual(["2027-01-05", "2027-02-04"]);
    expect(read.installments.reduce((sum, dup) => sum + dup.amountCentavos, 0)).toBe(6_384_000);
  });

  it("reads an NF-e whose tags carry a namespace prefix", () => {
    const prefixed = fresh.xml
      .replace(/<(\/?)(\w+)([ >])/g, "<$1nfe:$2$3")
      .replace('xmlns="', 'xmlns:nfe="');
    expect(readNfe(prefixed).issuer.name).toBe(UNKNOWN_SUPPLIER.name);
  });

  it("ignores a byte order mark", () => {
    expect(readNfe(`\uFEFF${known.xml}`).number).toBe(readNfe(known.xml).number);
  });

  it("reads an NFC-e (model 65) and refuses other models", () => {
    expect(readNfe(known.xml.replace("<mod>55</mod>", "<mod>65</mod>")).model).toBe("65");
    expect(readError(known.xml.replace("<mod>55</mod>", "<mod>57</mod>")).title).toBe(
      "Modelo de documento não suportado",
    );
  });

  it("keeps a wrong CNPJ or chave check digit for the checks instead of failing", () => {
    const nfe = readNfe(known.xml);
    const chave = nfe.chaveAcesso;
    const broken = chave.slice(0, 43) + String((Number(chave[43]) + 1) % 10);
    expect(readNfe(known.xml.replaceAll(chave, broken)).chaveAcesso).toBe(broken);
    const cnpj = nfe.issuer.cnpj ?? "";
    const wrong = cnpj.slice(0, 13) + String((Number(cnpj[13]) + 1) % 10);
    expect(
      readNfe(known.xml.replace(`<CNPJ>${cnpj}</CNPJ>`, `<CNPJ>${wrong}</CNPJ>`)).issuer.cnpj,
    ).toBe(wrong);
  });

  it.each([
    ["malformed XML", known.xml.slice(0, 600), "XML inválido"],
    [
      "an XML that is not an NF-e",
      "<extrato><saldo>10.00</saldo></extrato>",
      "Este XML não é uma NF-e",
    ],
    ["a DOCTYPE", `<!DOCTYPE x [<!ENTITY a "b">]>${known.xml}`, "XML recusado"],
    ["a file over 2 MB", `${known.xml}<!--${"x".repeat(2_000_001)}-->`, "XML grande demais"],
    ["a missing total", known.xml.replace(/<vNF>[^<]*<\/vNF>/, ""), "NF-e incompleta"],
    [
      "an impossible due date",
      known.xml.replace(/<dVenc>[^<]*/, "<dVenc>2027-02-30"),
      "NF-e com valor inválido",
    ],
    [
      "an Id that is not a chave",
      known.xml.replace(/Id="NFe\d+"/, 'Id="NFe123"'),
      "Chave de acesso ilegível",
    ],
  ])("explains %s", (_case, xml, title) => {
    const error = readError(xml);
    expect(error.title).toBe(title);
    expect(error.detail.length).toBeGreaterThan(10);
  });

  it("names the missing field in Portuguese", () => {
    expect(readError(known.xml.replace(/<vNF>[^<]*<\/vNF>/, "")).detail).toBe(
      "Falta o valor total no XML.",
    );
  });
});
