import { chaveAcessoCheckDigit } from "@ap/domain/chave-acesso";
import { makeCnpj } from "../data/cnpj";
import { SUPPLIERS } from "../data/suppliers";

/** The fictional company that receives every demo invoice. */
export const DEMO_BUYER = { name: "Indústria Exemplo do Vale Ltda", cnpj: makeCnpj("40571286") };

/** A fictional supplier that is not in the demo registry, to show the new-supplier path. */
export const UNKNOWN_SUPPLIER = {
  name: "Distribuidora Ventania Atacado Ltda",
  cnpj: makeCnpj("83026417"),
  uf: "31",
  city: "Uberlândia",
};

export type SampleKind = "known" | "new";

interface SampleItem {
  code: string;
  description: string;
  ncm: string;
  unit: string;
  quantity: number;
  unitPrice: number;
}

const DAY = 86_400_000;

const decimal = (centavos: number) =>
  `${Math.trunc(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const KNOWN_ITEMS: SampleItem[] = [
  {
    code: "PAP-A4-75",
    description: "Papel sulfite A4 75g caixa com 10 resmas",
    ncm: "48025610",
    unit: "CX",
    quantity: 6,
    unitPrice: 21_490,
  },
  {
    code: "TON-85A",
    description: "Toner compatível 85A",
    ncm: "84439933",
    unit: "UN",
    quantity: 4,
    unitPrice: 12_900,
  },
  {
    code: "CAN-AZ-50",
    description: "Caneta esferográfica azul caixa com 50",
    ncm: "96081000",
    unit: "CX",
    quantity: 3,
    unitPrice: 6_350,
  },
];

const NEW_ITEMS: SampleItem[] = [
  {
    code: "EPI-LUV-NIT",
    description: "Luva nitrílica sem pó caixa com 100",
    ncm: "40151900",
    unit: "CX",
    quantity: 600,
    unitPrice: 4_780,
  },
  {
    code: "EPI-OCU-INC",
    description: "Óculos de proteção incolor",
    ncm: "90049090",
    unit: "UN",
    quantity: 1_000,
    unitPrice: 1_890,
  },
  {
    code: "LIM-DET-5L",
    description: "Detergente industrial galão 5 L",
    ncm: "34022000",
    unit: "GL",
    quantity: 300,
    unitPrice: 5_420,
  },
];

/**
 * A synthetic NF-e 4.00 with valid CNPJs and chave check digit, for visitors without one.
 * The number comes from the day, so the same download sent twice is caught as a duplicate.
 */
export function buildSampleNfe(
  kind: SampleKind,
  now = Date.now(),
): { fileName: string; xml: string } {
  const papelaria = SUPPLIERS.find((supplier) => supplier.name.startsWith("Papelaria Ipiranga"));
  const issuer =
    kind === "known" && papelaria
      ? { name: papelaria.name, cnpj: papelaria.cnpj, uf: "35", city: "São Paulo", cMun: "3550308" }
      : { ...UNKNOWN_SUPPLIER, cMun: "3170206" };
  const items = kind === "known" ? KNOWN_ITEMS : NEW_ITEMS;
  const issuedMs = now - DAY;
  const issued = isoDay(issuedMs);
  const dayNumber = Math.floor(now / DAY) % 100_000;
  const number = String((kind === "known" ? 40_000 : 70_000) + (dayNumber % 9_000) + 1);
  const series = "1";
  const cNF = String((dayNumber * 7_919 + (kind === "known" ? 13 : 71)) % 100_000_000).padStart(
    8,
    "0",
  );
  const base = `${issuer.uf}${issued.slice(2, 4)}${issued.slice(5, 7)}${issuer.cnpj}55${series.padStart(3, "0")}${number.padStart(9, "0")}1${cNF}`;
  const dv = chaveAcessoCheckDigit(base);
  const chave = `${base}${dv}`;

  const products = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const total = products;
  const dups =
    kind === "known"
      ? [{ number: "001", due: isoDay(now + 20 * DAY), amount: total }]
      : [
          { number: "001", due: isoDay(now + 15 * DAY), amount: Math.round(total / 2) },
          { number: "002", due: isoDay(now + 45 * DAY), amount: total - Math.round(total / 2) },
        ];
  const tPag = kind === "known" ? "17" : "18";

  const det = items
    .map(
      (item, index) => `    <det nItem="${index + 1}">
      <prod>
        <cProd>${item.code}</cProd>
        <cEAN>SEM GTIN</cEAN>
        <xProd>${item.description}</xProd>
        <NCM>${item.ncm}</NCM>
        <CFOP>5102</CFOP>
        <uCom>${item.unit}</uCom>
        <qCom>${item.quantity}.0000</qCom>
        <vUnCom>${decimal(item.unitPrice)}00000000</vUnCom>
        <vProd>${decimal(item.quantity * item.unitPrice)}</vProd>
        <cEANTrib>SEM GTIN</cEANTrib>
        <uTrib>${item.unit}</uTrib>
        <qTrib>${item.quantity}.0000</qTrib>
        <vUnTrib>${decimal(item.unitPrice)}00000000</vUnTrib>
        <indTot>1</indTot>
      </prod>
      <imposto>
        <ICMS><ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS>
        <PIS><PISOutr><CST>99</CST><vBC>0.00</vBC><pPIS>0.00</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>
        <COFINS><COFINSOutr><CST>99</CST><vBC>0.00</vBC><pCOFINS>0.00</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>
      </imposto>
    </det>`,
    )
    .join("\n");

  const nfe = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe">
  <infNFe Id="NFe${chave}" versao="4.00">
    <ide>
      <cUF>${issuer.uf}</cUF>
      <cNF>${cNF}</cNF>
      <natOp>VENDA DE MERCADORIA</natOp>
      <mod>55</mod>
      <serie>${series}</serie>
      <nNF>${number}</nNF>
      <dhEmi>${issued}T10:24:00-03:00</dhEmi>
      <tpNF>1</tpNF>
      <idDest>1</idDest>
      <cMunFG>${issuer.cMun}</cMunFG>
      <tpImp>1</tpImp>
      <tpEmis>1</tpEmis>
      <cDV>${dv}</cDV>
      <tpAmb>2</tpAmb>
      <finNFe>1</finNFe>
      <indFinal>0</indFinal>
      <indPres>9</indPres>
      <procEmi>0</procEmi>
      <verProc>ap-autopilot-demo</verProc>
    </ide>
    <emit>
      <CNPJ>${issuer.cnpj}</CNPJ>
      <xNome>${issuer.name}</xNome>
      <enderEmit><xMun>${issuer.city}</xMun><UF>${kind === "known" ? "SP" : "MG"}</UF></enderEmit>
      <IE>ISENTO</IE>
      <CRT>1</CRT>
    </emit>
    <dest>
      <CNPJ>${DEMO_BUYER.cnpj}</CNPJ>
      <xNome>${DEMO_BUYER.name}</xNome>
      <indIEDest>9</indIEDest>
    </dest>
${det}
    <total>
      <ICMSTot>
        <vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP>
        <vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet>
        <vProd>${decimal(products)}</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg>
        <vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol>
        <vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro>
        <vNF>${decimal(total)}</vNF>
      </ICMSTot>
    </total>
    <transp><modFrete>9</modFrete></transp>
    <cobr>
      <fat><nFat>${number}</nFat><vOrig>${decimal(total)}</vOrig><vDesc>0.00</vDesc><vLiq>${decimal(total)}</vLiq></fat>
${dups.map((dup) => `      <dup><nDup>${dup.number}</nDup><dVenc>${dup.due}</dVenc><vDup>${decimal(dup.amount)}</vDup></dup>`).join("\n")}
    </cobr>
    <pag>
      <detPag><tPag>${tPag}</tPag><vPag>${decimal(total)}</vPag></detPag>
    </pag>
    <infAdic>
      <infCpl>Documento ficticio gerado pela demo do AP Autopilot. Empresas inventadas, sem valor fiscal.</infCpl>
    </infAdic>
  </infNFe>
</NFe>`;

  const body =
    kind === "known"
      ? `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
${nfe}
<protNFe versao="4.00">
  <infProt>
    <tpAmb>2</tpAmb>
    <verAplic>DEMO</verAplic>
    <chNFe>${chave}</chNFe>
    <dhRecbto>${issued}T10:24:41-03:00</dhRecbto>
    <nProt>1${issuer.uf}${String(dayNumber).padStart(12, "0")}</nProt>
    <cStat>100</cStat>
    <xMotivo>Autorizado o uso da NF-e</xMotivo>
  </infProt>
</protNFe>
</nfeProc>`
      : nfe;

  return {
    fileName: kind === "known" ? `NFe${chave}.xml` : `nfe-fornecedor-novo-${number}.xml`,
    xml: `<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`,
  };
}
