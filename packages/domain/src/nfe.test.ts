import { describe, expect, it } from "vitest";
import { buildChave, buildNfeXml } from "../test/support/nfe-builder.js";
import { NfeParseError, parseNfeXml, type NfeErrorCode } from "./nfe.js";

function expectNfeError(xml: string, code: NfeErrorCode): void {
  try {
    parseNfeXml(xml);
  } catch (error) {
    expect(error).toBeInstanceOf(NfeParseError);
    expect((error as NfeParseError).code).toBe(code);
    return;
  }
  throw new Error("expected parseNfeXml to throw");
}

describe("parseNfeXml", () => {
  it("reads the header, parties, items, totals and duplicates", () => {
    const nfe = parseNfeXml(buildNfeXml());

    expect(nfe.chaveAcesso).toBe(buildChave());
    expect(nfe).toMatchObject({
      model: "55",
      series: "1",
      number: "1234",
      issuedAt: "2026-12-01T10:00:00-03:00",
      issueDate: "2026-12-01",
      issuer: {
        cnpj: "11222333000181",
        name: "Papelaria Ficticia Ltda",
        tradeName: "Papel & Cia",
        stateRegistration: "123456789110",
      },
      recipient: { cnpj: "45997418000153", name: "Cliente de Teste SA" },
      totals: { products: 115_000, freight: 0, discount: 0, invoice: 115_000 },
      installments: [{ number: "001", dueDate: "2027-01-15", amount: 115_000 }],
      paymentMethods: ["15"],
    });
    expect(nfe.items).toEqual([
      {
        line: 1,
        code: "PAP-A4",
        description: "Papel A4 75g caixa",
        ncm: "48025610",
        cfop: "5102",
        unit: "UN",
        quantity: 100_000,
        total: 25_000,
      },
      expect.objectContaining({ line: 2, code: "TON-85A", quantity: 20_000, total: 90_000 }),
    ]);
    expect(nfe.protocol).toBeUndefined();
  });

  it("reads an nfeProc with the authorization protocol", () => {
    const nfe = parseNfeXml(buildNfeXml({ withProtocol: true }));
    expect(nfe.protocol).toEqual({
      status: "100",
      protocolNumber: "135260000000001",
      receivedAt: "2026-12-01T10:00:05-03:00",
    });
  });

  it("keeps a single item and a single duplicate as lists", () => {
    const nfe = parseNfeXml(
      buildNfeXml({
        items: [{ code: "X", description: "Servico", quantity: "1", total: "1150.00" }],
        duplicates: [],
      }),
    );
    expect(nfe.items).toHaveLength(1);
    expect(nfe.installments).toEqual([]);
  });

  it("reads several duplicates in order", () => {
    const nfe = parseNfeXml(
      buildNfeXml({
        duplicates: [
          { number: "001", dueDate: "2027-01-15", amount: "575.00" },
          { number: "002", dueDate: "2027-02-15", amount: "575.00" },
        ],
      }),
    );
    expect(nfe.installments.map((dup) => dup.dueDate)).toEqual(["2027-01-15", "2027-02-15"]);
  });

  it("accepts an issuer with an alphanumeric CNPJ", () => {
    const nfe = parseNfeXml(buildNfeXml({ issuerCnpj: "12ABC34501DE35" }));
    expect(nfe.issuer.cnpj).toBe("12ABC34501DE35");
  });

  it("decodes escaped characters in text fields", () => {
    const xml = buildNfeXml().replace("Toner 85A compativel", "Toner &lt;85A&gt; &#233;");
    expect(parseNfeXml(xml).items[1]?.description).toBe("Toner <85A> é");
  });
});

describe("parseNfeXml with hostile or broken input", () => {
  it("refuses XXE before reading anything", () => {
    const xml = buildNfeXml().replace(
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<?xml version="1.0"?><!DOCTYPE NFe [<!ENTITY x SYSTEM "file:///etc/passwd">]>',
    );
    expectNfeError(xml.replace("Papelaria Ficticia Ltda", "&x;"), "unsafe_xml");
  });

  it("reports truncated XML as malformed", () => {
    const xml = buildNfeXml();
    expectNfeError(xml.slice(0, xml.length / 2), "malformed_xml");
  });

  it("refuses an XML that is not an NF-e", () => {
    expectNfeError("<boleto><valor>10</valor></boleto>", "not_nfe");
  });

  it("refuses a chave with the wrong check digit", () => {
    const chave = buildChave();
    const broken = chave.slice(0, 43) + String((Number(chave[43]) + 1) % 10);
    expectNfeError(buildNfeXml().replace(`NFe${chave}`, `NFe${broken}`), "invalid_value");
  });

  it("refuses an Id with padding around the chave", () => {
    const chave = buildChave();
    expectNfeError(buildNfeXml().replace(`NFe${chave}`, `NFe ${chave}`), "invalid_value");
  });

  it("detects an issuer CNPJ that is not the one in the chave", () => {
    const xml = buildNfeXml().replace("<CNPJ>11222333000181</CNPJ>", "<CNPJ>45997418000153</CNPJ>");
    expectNfeError(xml, "inconsistent");
  });

  it.each([
    ["number", "<nNF>1234</nNF>", "<nNF>1235</nNF>"],
    ["series", "<serie>1</serie>", "<serie>2</serie>"],
    ["UF", "<cUF>35</cUF>", "<cUF>33</cUF>"],
  ])("detects a %s that disagrees with the chave", (_field, from, to) => {
    expectNfeError(buildNfeXml().replace(from, to), "inconsistent");
  });

  it("detects a protocol issued for another chave", () => {
    const other = buildChave({ number: "9999" });
    const xml = buildNfeXml({ withProtocol: true }).replace(
      `<chNFe>${buildChave()}</chNFe>`,
      `<chNFe>${other}</chNFe>`,
    );
    expectNfeError(xml, "inconsistent");
  });

  it("refuses an invalid issuer CNPJ", () => {
    expectNfeError(buildNfeXml({ issuerCnpj: "11222333000180" }), "invalid_value");
  });

  it.each([
    ["a float written with a comma", "<vNF>1150.00</vNF>", "<vNF>1150,00</vNF>"],
    ["a negative total", "<vNF>1150.00</vNF>", "<vNF>-1150.00</vNF>"],
    ["an absurd total", "<vNF>1150.00</vNF>", `<vNF>${"9".repeat(40)}.00</vNF>`],
    ["an impossible due date", "<dVenc>2027-01-15</dVenc>", "<dVenc>2027-02-30</dVenc>"],
    ["a quantity in scientific notation", "<qCom>10.0000</qCom>", "<qCom>1e1</qCom>"],
    [
      "an emission date that is not a date",
      "<dhEmi>2026-12-01T10:00:00-03:00</dhEmi>",
      "<dhEmi>ontem</dhEmi>",
    ],
  ])("refuses %s", (_reason, from, to) => {
    expectNfeError(buildNfeXml().replace(from, to), "invalid_value");
  });

  it.each([
    ["the issuer name", /<xNome>Papelaria Ficticia Ltda<\/xNome>/],
    ["the invoice total", /<vNF>[^<]*<\/vNF>/],
    ["the issuer CNPJ", /<CNPJ>11222333000181<\/CNPJ>/],
    ["the items", /<det [\s\S]*<\/det>/],
    ["the ide block", /<ide>[\s\S]*<\/ide>/],
    ["an item's product block", /<prod>[\s\S]*?<\/prod>/],
    ["the protocol status", /<cStat>100<\/cStat>/],
  ])("reports missing %s", (_field, pattern) => {
    expectNfeError(buildNfeXml({ withProtocol: true }).replace(pattern, ""), "missing_field");
  });

  it("defaults line numbers and duplicate numbers when they are absent", () => {
    const xml = buildNfeXml().replace('<det nItem="1">', "<det>").replace("<nDup>001</nDup>", "");
    const nfe = parseNfeXml(xml);
    expect(nfe.items[0]?.line).toBe(1);
    expect(nfe.installments[0]?.number).toBe("");
  });
});

describe("parseNfeXml without identifier verification", () => {
  const lenient = { verifyIdentifiers: false } as const;

  it("reads a chave with the wrong check digit and leaves it to the checks", () => {
    const chave = buildChave();
    const broken = chave.slice(0, 43) + String((Number(chave[43]) + 1) % 10);
    const nfe = parseNfeXml(buildNfeXml().replace(`NFe${chave}`, `NFe${broken}`), lenient);
    expect(nfe.chaveAcesso).toBe(broken);
  });

  it("reads an invalid issuer CNPJ as written", () => {
    const xml = buildNfeXml().replace("<CNPJ>11222333000181</CNPJ>", "<CNPJ>11222333000180</CNPJ>");
    expect(parseNfeXml(xml, lenient).issuer.cnpj).toBe("11222333000180");
  });

  it("still refuses an Id that is not shaped like a chave", () => {
    const chave = buildChave();
    expect(() => parseNfeXml(buildNfeXml().replace(`NFe${chave}`, "NFe123"), lenient)).toThrow(
      NfeParseError,
    );
  });
});
