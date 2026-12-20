const SHAPE = /^\d{6}[0-9A-Z]{14}\d{24}$/;

export interface ChaveAcesso {
  readonly chave: string;
  readonly uf: string;
  readonly issuedYearMonth: string;
  readonly emitterCnpj: string;
  readonly model: string;
  readonly series: string;
  readonly number: string;
  readonly emissionType: string;
  readonly numericCode: string;
  readonly checkDigit: number;
}

export function normalizeChaveAcesso(input: string): string {
  return input
    .trim()
    .replace(/^NFe/i, "")
    .replace(/[\s.-]/g, "")
    .toUpperCase();
}

// Same mod 11 as the NF-e manual: weights 2..9 from the right, 10 and 11 become 0.
// Letters only appear in the CNPJ slice (alphanumeric CNPJ) and count as ASCII - 48.
export function chaveAcessoCheckDigit(first43: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = first43.length - 1; i >= 0; i--) {
    sum += (first43.charCodeAt(i) - 48) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const digit = 11 - (sum % 11);
  return digit >= 10 ? 0 : digit;
}

export function isValidChaveAcesso(input: string): boolean {
  const chave = normalizeChaveAcesso(input);
  if (!SHAPE.test(chave)) return false;
  return chaveAcessoCheckDigit(chave.slice(0, 43)) === Number(chave[43]);
}

export class InvalidChaveAcessoError extends Error {
  override name = "InvalidChaveAcessoError";
}

export function parseChaveAcesso(input: string): ChaveAcesso {
  const chave = normalizeChaveAcesso(input);
  if (!isValidChaveAcesso(chave)) {
    throw new InvalidChaveAcessoError(`Invalid chave de acesso: "${input.slice(0, 60)}"`);
  }
  return {
    chave,
    uf: chave.slice(0, 2),
    issuedYearMonth: chave.slice(2, 6),
    emitterCnpj: chave.slice(6, 20),
    model: chave.slice(20, 22),
    series: chave.slice(22, 25),
    number: chave.slice(25, 34),
    emissionType: chave.slice(34, 35),
    numericCode: chave.slice(35, 43),
    checkDigit: Number(chave[43]),
  };
}
