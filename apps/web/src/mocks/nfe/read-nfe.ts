import { NfeParseError, parseNfeXml, type ParsedNfe } from "@ap/domain/nfe";
import { QUANTITY_SCALE } from "@ap/domain/decimal";
import { lineItems, type ReadInvoice } from "./intake";

/** Same ceiling as the API: no real NF-e comes close to it. */
export const MAX_NFE_BYTES = 2_000_000;

/** NF-e (55) and NFC-e (65) share the layout; anything else is another document. */
const MODELS = new Set(["55", "65"]);

/** A file the demo could not read, worded for the person who sent it. */
export class NfeReadError extends Error {
  override name = "NfeReadError";

  constructor(
    readonly title: string,
    readonly detail: string,
  ) {
    super(detail);
  }
}

const MISSING_FIELD: Record<string, string> = {
  "ide/dhEmi": "a data de emissão",
  "ide/nNF": "o número da nota",
  "ide/serie": "a série",
  "ide/mod": "o modelo",
  "emit/xNome": "o nome do emitente",
  "ICMSTot/vNF": "o valor total",
  "ICMSTot/vProd": "o total dos produtos",
};

function missingWhat(message: string): string {
  const path = /missing (\S+)/.exec(message)?.[1];
  if (!path) return "um campo obrigatório";
  if (message.includes("no items")) return "os itens";
  if (message.includes("ide or emit")) return "o bloco ide ou emit";
  if (message.includes("issuer has no CNPJ")) return "o CNPJ do emitente";
  return MISSING_FIELD[path] ?? `o campo ${path}`;
}

function explain(error: NfeParseError): NfeReadError {
  switch (error.code) {
    case "unsafe_xml":
      return error.message.includes("larger")
        ? new NfeReadError("XML grande demais", "Um XML de NF-e tem poucos KB. O limite é 2 MB.")
        : new NfeReadError(
            "XML recusado",
            "Arquivos com DOCTYPE ou ENTITY não são aceitos: nenhuma NF-e precisa disso, e é assim que se ataca um leitor de XML.",
          );
    case "malformed_xml": {
      const line = /line (\d+)/.exec(error.message)?.[1];
      return new NfeReadError(
        "XML inválido",
        `O arquivo não é um XML bem formado${line ? ` (problema na linha ${line})` : ""}. Confira se ele não foi cortado ou editado à mão.`,
      );
    }
    case "not_nfe":
      return new NfeReadError(
        "Este XML não é uma NF-e",
        "Não achamos o bloco NFe/infNFe. Envie o XML da nota, o arquivo que o fornecedor manda junto com o DANFE.",
      );
    case "missing_field":
      return new NfeReadError("NF-e incompleta", `Falta ${missingWhat(error.message)} no XML.`);
    case "invalid_value":
      return error.message.includes("Id")
        ? new NfeReadError(
            "Chave de acesso ilegível",
            "O atributo Id do infNFe deveria ser NFe seguido de 44 caracteres.",
          )
        : new NfeReadError(
            "NF-e com valor inválido",
            `Um campo não tem o formato da SEFAZ (${error.message.replace(/^NF-e field /, "").replace(/ has an invalid value$/, "")}).`,
          );
    case "inconsistent":
      return new NfeReadError("NF-e inconsistente", "A chave de acesso não bate com a nota.");
  }
}

/**
 * Reads an NF-e with the same parser the API uses. A wrong CNPJ or chave check digit is
 * not an error here: it becomes a failed check, the way the workflow reports it.
 */
export function readNfe(xml: string): ParsedNfe {
  if (xml.length > MAX_NFE_BYTES) {
    throw new NfeReadError("XML grande demais", "Um XML de NF-e tem poucos KB. O limite é 2 MB.");
  }
  let nfe: ParsedNfe;
  try {
    nfe = parseNfeXml(xml.replace(/^\uFEFF/, ""), { verifyIdentifiers: false });
  } catch (error) {
    if (error instanceof NfeParseError) throw explain(error);
    throw error;
  }
  if (!MODELS.has(nfe.model)) {
    throw new NfeReadError(
      "Modelo de documento não suportado",
      `Este XML é do modelo ${nfe.model}. A demo lê NF-e (modelo 55) e NFC-e (modelo 65).`,
    );
  }
  return nfe;
}

/** The NF-e in the shape the demo intake takes, shared with the DANFE reader. */
export function toReadInvoice(nfe: ParsedNfe): ReadInvoice {
  return {
    reading: "nfe_xml",
    chaveAcesso: nfe.chaveAcesso,
    model: nfe.model,
    series: nfe.series,
    number: nfe.number,
    issueDate: nfe.issueDate,
    issuer: { cnpj: nfe.issuer.cnpj ?? "", name: nfe.issuer.name },
    recipientCnpj: nfe.recipient?.cnpj ?? null,
    totalCentavos: nfe.totals.invoice,
    items: lineItems(nfe.items, QUANTITY_SCALE),
    installments: nfe.installments.map((dup) => ({
      number: dup.number,
      dueDate: dup.dueDate,
      amountCentavos: dup.amount,
    })),
    paymentMethods: [...nfe.paymentMethods],
    linhaDigitavel: null,
  };
}
