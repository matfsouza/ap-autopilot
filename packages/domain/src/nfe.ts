import { localDate, localDateFromIso, type LocalDate } from "./calendar.js";
import { isValidChaveAcesso, parseChaveAcesso } from "./chave-acesso.js";
import { isValidCnpj, normalizeCnpj } from "./cnpj.js";
import { parseDecimalCentavos, parseQuantity } from "./decimal.js";
import type { Centavos } from "./money.js";
import {
  NfeParseError,
  type NfeInstallment,
  type NfeItem,
  type NfeParty,
  type NfeProtocol,
  type NfeTotals,
  type ParsedNfe,
} from "./nfe-types.js";
import { MalformedXmlError, UnsafeXmlError, parseXml, type XmlNode } from "./safe-xml.js";
import { child, children, optionalText } from "./xml-fields.js";

export * from "./nfe-types.js";

const ARRAY_PATHS = new Set(
  ["det", "cobr.dup", "pag.detPag"].flatMap((path) => [
    `NFe.infNFe.${path}`,
    `nfeProc.NFe.infNFe.${path}`,
  ]),
);

function required(node: XmlNode | undefined, name: string, where: string): string {
  const value = optionalText(node, name);
  if (value === undefined) {
    throw new NfeParseError("missing_field", `NF-e is missing ${where}/${name}`);
  }
  return value;
}

function convert<T>(field: string, value: string, parse: (value: string) => T): T {
  try {
    return parse(value);
  } catch {
    throw new NfeParseError("invalid_value", `NF-e field ${field} has an invalid value`);
  }
}

function amount(node: XmlNode | undefined, name: string, where: string): Centavos {
  return convert(`${where}/${name}`, required(node, name, where), parseDecimalCentavos);
}

function optionalAmount(node: XmlNode | undefined, name: string): Centavos {
  return convert(name, optionalText(node, name) ?? "0", parseDecimalCentavos);
}

function party(node: XmlNode, where: string, strict: boolean): NfeParty {
  const cnpj = optionalText(node, "CNPJ");
  const cpf = optionalText(node, "CPF");
  if (strict && cnpj !== undefined && !isValidCnpj(cnpj)) {
    throw new NfeParseError("invalid_value", `NF-e ${where} has an invalid CNPJ`);
  }
  const tradeName = optionalText(node, "xFant");
  const stateRegistration = optionalText(node, "IE");
  return {
    ...(cnpj !== undefined && { cnpj: normalizeCnpj(cnpj) }),
    ...(cpf !== undefined && { cpf }),
    name: required(node, "xNome", where),
    ...(tradeName !== undefined && { tradeName }),
    ...(stateRegistration !== undefined && { stateRegistration }),
  };
}

function item(det: XmlNode, index: number): NfeItem {
  const prod = child(det, "prod");
  const where = `det[${index + 1}]/prod`;
  if (!prod) throw new NfeParseError("missing_field", `NF-e is missing ${where}`);
  const ncm = optionalText(prod, "NCM");
  const cfop = optionalText(prod, "CFOP");
  return {
    line: Number(optionalText(det, "@nItem") ?? index + 1),
    code: required(prod, "cProd", where),
    description: required(prod, "xProd", where),
    ...(ncm !== undefined && { ncm }),
    ...(cfop !== undefined && { cfop }),
    unit: required(prod, "uCom", where),
    quantity: convert(`${where}/qCom`, required(prod, "qCom", where), parseQuantity),
    total: amount(prod, "vProd", where),
  };
}

function installment(dup: XmlNode): NfeInstallment {
  const dueDate: LocalDate = convert("dup/dVenc", required(dup, "dVenc", "dup"), localDate);
  return {
    number: optionalText(dup, "nDup") ?? "",
    dueDate,
    amount: amount(dup, "vDup", "dup"),
  };
}

function totals(infNFe: XmlNode): NfeTotals {
  const icms = child(child(infNFe, "total") ?? {}, "ICMSTot");
  return {
    products: amount(icms, "vProd", "ICMSTot"),
    freight: optionalAmount(icms, "vFrete"),
    discount: optionalAmount(icms, "vDesc"),
    invoice: amount(icms, "vNF", "ICMSTot"),
  };
}

function protocol(root: XmlNode): NfeProtocol | undefined {
  const infProt = child(child(root, "protNFe") ?? {}, "infProt");
  if (!infProt) return undefined;
  const protocolNumber = optionalText(infProt, "nProt");
  const receivedAt = optionalText(infProt, "dhRecbto");
  return {
    status: required(infProt, "cStat", "infProt"),
    ...(protocolNumber !== undefined && { protocolNumber }),
    ...(receivedAt !== undefined && { receivedAt }),
  };
}

function readDocument(xml: string): XmlNode {
  try {
    return parseXml(xml, ARRAY_PATHS);
  } catch (error) {
    if (error instanceof UnsafeXmlError) throw new NfeParseError("unsafe_xml", error.message);
    if (error instanceof MalformedXmlError) throw new NfeParseError("malformed_xml", error.message);
    throw error;
  }
}

function assertChaveMatches(chave: string, ide: XmlNode, issuer: NfeParty, root: XmlNode): void {
  const parts = parseChaveAcesso(chave);
  const expectations: [string, string, string | undefined][] = [
    ["UF", parts.uf, optionalText(ide, "cUF")],
    ["model", parts.model, optionalText(ide, "mod")],
    ["series", parts.series, optionalText(ide, "serie")?.padStart(3, "0")],
    ["number", parts.number, optionalText(ide, "nNF")?.padStart(9, "0")],
    ["issuer CNPJ", parts.emitterCnpj, issuer.cnpj],
  ];
  const protocolChave = optionalText(child(child(root, "protNFe") ?? {}, "infProt"), "chNFe");
  if (protocolChave !== undefined) expectations.push(["protocol", chave, protocolChave]);

  for (const [field, fromChave, fromBody] of expectations) {
    if (fromBody !== undefined && fromChave !== fromBody) {
      throw new NfeParseError("inconsistent", `Chave de acesso does not match the NF-e ${field}`);
    }
  }
}

export interface ParseNfeOptions {
  /**
   * When false, a wrong CNPJ or chave check digit, or a chave that disagrees with the body,
   * is left for the invoice checks to report instead of rejecting the file. Default true.
   */
  readonly verifyIdentifiers?: boolean;
}

export function parseNfeXml(xml: string, options: ParseNfeOptions = {}): ParsedNfe {
  const strict = options.verifyIdentifiers ?? true;
  const document = readDocument(xml);
  const root = child(document, "nfeProc") ?? document;
  const infNFe = child(child(root, "NFe") ?? {}, "infNFe");
  if (!infNFe) throw new NfeParseError("not_nfe", "Document is not an NF-e (no NFe/infNFe)");

  const id = optionalText(infNFe, "@Id") ?? "";
  const chave = id.slice(3);
  if (!/^NFe[0-9A-Z]{44}$/.test(id) || (strict && !isValidChaveAcesso(chave))) {
    throw new NfeParseError("invalid_value", "infNFe Id is not a valid chave de acesso");
  }

  const ide = child(infNFe, "ide");
  const emit = child(infNFe, "emit");
  if (!ide || !emit) throw new NfeParseError("missing_field", "NF-e is missing ide or emit");
  const issuer = party(emit, "emit", strict);
  if (issuer.cnpj === undefined) {
    throw new NfeParseError("missing_field", "NF-e issuer has no CNPJ");
  }
  if (strict) assertChaveMatches(chave, ide, issuer, root);

  const dest = child(infNFe, "dest");
  const items = children(infNFe, "det").map(item);
  if (items.length === 0) throw new NfeParseError("missing_field", "NF-e has no items");
  const issuedAt = required(ide, "dhEmi", "ide");
  const proto = protocol(root);

  return {
    chaveAcesso: chave,
    model: required(ide, "mod", "ide"),
    series: required(ide, "serie", "ide"),
    number: required(ide, "nNF", "ide"),
    issuedAt,
    issueDate: convert("ide/dhEmi", issuedAt, localDateFromIso),
    issuer,
    ...(dest && { recipient: party(dest, "dest", strict) }),
    items,
    totals: totals(infNFe),
    installments: children(child(infNFe, "cobr") ?? {}, "dup").map(installment),
    paymentMethods: children(child(infNFe, "pag") ?? {}, "detPag")
      .map((detPag) => optionalText(detPag, "tPag"))
      .filter((code): code is string => code !== undefined),
    ...(proto && { protocol: proto }),
  };
}
