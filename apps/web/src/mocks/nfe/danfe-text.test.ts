import { chaveAcessoCheckDigit } from "@ap/domain/chave-acesso";
import { describe, expect, it } from "vitest";
import { SUPPLIERS } from "../data/suppliers";
import { findChaves, findLinhaDigitavel, readDanfeText } from "./danfe-text";
import { UNKNOWN_SUPPLIER } from "./sample-nfe";

const NOW = Date.parse("2026-12-21T15:00:00Z");
const papelaria = SUPPLIERS.find((supplier) => supplier.name.startsWith("Papelaria"));
if (!papelaria) throw new Error("missing supplier");
const base = `352612${papelaria.cnpj}55001000004821100000017`;
const chave = `${base}${chaveAcessoCheckDigit(base)}`;
const grouped = chave.replace(/(.{4})(?=.)/g, "$1 ");

const danfe = `DANFE DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRÔNICA 0 - ENTRADA 1 - SAÍDA 1
Nº 000.004.821 SÉRIE 1 CHAVE DE ACESSO ${grouped}
Consulta de autenticidade no portal nacional da NF-e PROTOCOLO DE AUTORIZAÇÃO DE USO 135260000123456 20/12/2026 10:24:41
DESTINATÁRIO / REMETENTE DATA DA EMISSÃO 20/12/2026
FATURA / DUPLICATA Núm. 001 Venc. 10/01/2027 Valor R$ 1.995,90
CÁLCULO DO IMPOSTO VALOR TOTAL DOS PRODUTOS 1.995,90 VALOR TOTAL DA NOTA 1.995,90`;

describe("readDanfeText", () => {
  it("reads the chave, total and dates from a DANFE text layer", () => {
    expect(readDanfeText(danfe, NOW)).toMatchObject({
      reading: "danfe_text",
      chaveAcesso: chave,
      model: "55",
      series: "1",
      number: "4821",
      issueDate: "2026-12-20",
      issuer: { cnpj: papelaria.cnpj, name: papelaria.name },
      totalCentavos: 199_590,
      installments: [{ dueDate: "2027-01-10", amountCentavos: 199_590 }],
      linhaDigitavel: null,
    });
  });

  it("returns nothing without a valid chave, so the demo says it could not read it", () => {
    const digit = (Number(chave[43]) + 1) % 10;
    expect(readDanfeText(danfe.replace(grouped, chave.slice(0, 43) + digit), NOW)).toBeNull();
    expect(readDanfeText("Boleto de cobrança sem chave", NOW)).toBeNull();
    expect(readDanfeText("", NOW)).toBeNull();
  });

  it("does not take a valid-looking window out of a longer number", () => {
    expect(findChaves(`12${chave}`)).toEqual([]);
    expect(findChaves(`código ${chave} fim`)).toEqual([chave]);
  });

  it("leaves the issuer name empty for a CNPJ outside the registry", () => {
    const other = `312612${UNKNOWN_SUPPLIER.cnpj}55001000000072110000003`;
    const valid = `${other}${chaveAcessoCheckDigit(other)}`;
    const read = readDanfeText(danfe.replace(grouped, valid), NOW);
    expect(read?.issuer).toEqual({ cnpj: UNKNOWN_SUPPLIER.cnpj, name: null });
  });
});

describe("findLinhaDigitavel", () => {
  it("ignores numbers that look like a linha but fail the check digits", () => {
    expect(findLinhaDigitavel("23790.12345 60000.000003 00000.000000 1 99990000010000")).toBeNull();
  });
});
