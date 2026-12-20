import { chaveAcessoCheckDigit } from "@ap/domain";
import { signNfeXml } from "../../../packages/domain/test/support/nfe-signer.js";

export interface NfeItem {
  code: string;
  description: string;
  quantity: number;
  unitCentavos: number;
}

export interface NfeSpec {
  issuerCnpj: string;
  issuerName: string;
  number: number;
  issuedAt: string;
  dueDate: string;
  items: NfeItem[];
  /** Changes the total after signing, which the signature check must catch. */
  tamperTotal?: boolean;
}

const RECIPIENT_CNPJ = "45997418000153";

const reais = (centavos: number) =>
  `${Math.trunc(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;

export const totalOf = (items: readonly NfeItem[]) =>
  items.reduce((sum, item) => sum + item.quantity * item.unitCentavos, 0);

function chave(spec: NfeSpec): string {
  const yymm = spec.issuedAt.slice(2, 4) + spec.issuedAt.slice(5, 7);
  const base = `35${yymm}${spec.issuerCnpj}55001${String(spec.number).padStart(9, "0")}1${String(
    spec.number * 7919,
  )
    .padStart(8, "0")
    .slice(-8)}`;
  return base + String(chaveAcessoCheckDigit(base));
}

/** A signed NF-e 4.00 good enough for the parser and the signature check. */
export function nfeXml(spec: NfeSpec): { xml: string; chave: string; totalCentavos: number } {
  const key = chave(spec);
  const total = totalOf(spec.items);
  const dets = spec.items
    .map(
      (item, i) =>
        `<det nItem="${i + 1}"><prod><cProd>${item.code}</cProd><cEAN>SEM GTIN</cEAN><xProd>${item.description}</xProd><NCM>48025610</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>${item.quantity}.0000</qCom><vUnCom>${reais(item.unitCentavos)}00000000</vUnCom><vProd>${reais(item.quantity * item.unitCentavos)}</vProd><indTot>1</indTot></prod><imposto><vTotTrib>0.00</vTotTrib></imposto></det>`,
    )
    .join("");
  const nfe = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${key}" versao="4.00"><ide><cUF>35</cUF><cNF>${key.slice(35, 43)}</cNF><natOp>VENDA</natOp><mod>55</mod><serie>1</serie><nNF>${spec.number}</nNF><dhEmi>${spec.issuedAt}</dhEmi><tpNF>1</tpNF><tpEmis>1</tpEmis><cDV>${key.slice(-1)}</cDV><tpAmb>2</tpAmb></ide><emit><CNPJ>${spec.issuerCnpj}</CNPJ><xNome>${spec.issuerName}</xNome><IE>123456789110</IE></emit><dest><CNPJ>${RECIPIENT_CNPJ}</CNPJ><xNome>Demo Industria SA</xNome></dest>${dets}<total><ICMSTot><vBC>0.00</vBC><vProd>${reais(total)}</vProd><vFrete>0.00</vFrete><vDesc>0.00</vDesc><vNF>${reais(total)}</vNF></ICMSTot></total><cobr><fat><nFat>${spec.number}</nFat><vOrig>${reais(total)}</vOrig><vLiq>${reais(total)}</vLiq></fat><dup><nDup>001</nDup><dVenc>${spec.dueDate}</dVenc><vDup>${reais(total)}</vDup></dup></cobr><pag><detPag><tPag>15</tPag><vPag>${reais(total)}</vPag></detPag></pag></infNFe></NFe>`;
  let xml = signNfeXml(`<?xml version="1.0" encoding="UTF-8"?>${nfe}`);
  if (spec.tamperTotal)
    xml = xml.replace(`<vNF>${reais(total)}</vNF>`, `<vNF>${reais(total + 900_000)}</vNF>`);
  return { xml, chave: key, totalCentavos: spec.tamperTotal ? total + 900_000 : total };
}
