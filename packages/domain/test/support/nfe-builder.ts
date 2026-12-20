import { chaveAcessoCheckDigit } from "../../src/chave-acesso.js";

export interface NfeFixture {
  issuerCnpj?: string;
  recipientCnpj?: string;
  series?: string;
  number?: string;
  uf?: string;
  issuedAt?: string;
  items?: { code: string; description: string; quantity: string; total: string }[];
  invoiceTotal?: string;
  duplicates?: { number: string; dueDate: string; amount: string }[];
  withProtocol?: boolean;
}

export function buildChave(fixture: NfeFixture = {}): string {
  const base =
    (fixture.uf ?? "35") +
    "2612" +
    (fixture.issuerCnpj ?? "11222333000181") +
    "55" +
    (fixture.series ?? "1").padStart(3, "0") +
    (fixture.number ?? "1234").padStart(9, "0") +
    "1" +
    "12345678";
  return base + String(chaveAcessoCheckDigit(base));
}

export function buildNfeXml(fixture: NfeFixture = {}): string {
  const chave = buildChave(fixture);
  const items = fixture.items ?? [
    { code: "PAP-A4", description: "Papel A4 75g caixa", quantity: "10.0000", total: "250.00" },
    { code: "TON-85A", description: "Toner 85A compativel", quantity: "2.0000", total: "900.00" },
  ];
  const dets = items
    .map(
      (item, i) => `<det nItem="${i + 1}"><prod><cProd>${item.code}</cProd><cEAN>SEM GTIN</cEAN>
<xProd>${item.description}</xProd><NCM>48025610</NCM><CFOP>5102</CFOP><uCom>UN</uCom>
<qCom>${item.quantity}</qCom><vUnCom>1.0000000000</vUnCom><vProd>${item.total}</vProd>
<indTot>1</indTot></prod><imposto><vTotTrib>0.00</vTotTrib></imposto></det>`,
    )
    .join("");
  const dups = (fixture.duplicates ?? [{ number: "001", dueDate: "2027-01-15", amount: "1150.00" }])
    .map(
      (dup) =>
        `<dup><nDup>${dup.number}</nDup><dVenc>${dup.dueDate}</dVenc><vDup>${dup.amount}</vDup></dup>`,
    )
    .join("");
  const nfe = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00">
<ide><cUF>${fixture.uf ?? "35"}</cUF><cNF>12345678</cNF><natOp>VENDA</natOp><mod>55</mod>
<serie>${fixture.series ?? "1"}</serie><nNF>${fixture.number ?? "1234"}</nNF>
<dhEmi>${fixture.issuedAt ?? "2026-12-01T10:00:00-03:00"}</dhEmi><tpNF>1</tpNF><tpEmis>1</tpEmis>
<cDV>${chave.slice(-1)}</cDV><tpAmb>2</tpAmb></ide>
<emit><CNPJ>${fixture.issuerCnpj ?? "11222333000181"}</CNPJ><xNome>Papelaria Ficticia Ltda</xNome>
<xFant>Papel &amp; Cia</xFant><IE>123456789110</IE></emit>
<dest><CNPJ>${fixture.recipientCnpj ?? "45997418000153"}</CNPJ><xNome>Cliente de Teste SA</xNome></dest>
${dets}
<total><ICMSTot><vBC>0.00</vBC><vProd>1150.00</vProd><vFrete>0.00</vFrete><vDesc>0.00</vDesc>
<vNF>${fixture.invoiceTotal ?? "1150.00"}</vNF></ICMSTot></total>
<cobr><fat><nFat>1234</nFat><vOrig>1150.00</vOrig><vLiq>1150.00</vLiq></fat>${dups}</cobr>
<pag><detPag><tPag>15</tPag><vPag>1150.00</vPag></detPag></pag>
</infNFe></NFe>`;
  if (!fixture.withProtocol) return `<?xml version="1.0" encoding="UTF-8"?>${nfe}`;
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">${nfe}
<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><chNFe>${chave}</chNFe>
<dhRecbto>2026-12-01T10:00:05-03:00</dhRecbto><nProt>135260000000001</nProt><cStat>100</cStat>
</infProt></protNFe></nfeProc>`;
}
