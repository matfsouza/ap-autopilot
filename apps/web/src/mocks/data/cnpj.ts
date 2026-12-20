const W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const W2 = [6, ...W1];

function digit(base: string, weights: number[]): number {
  const sum = weights.reduce((acc, weight, i) => acc + Number(base[i]) * weight, 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** Builds a CNPJ with correct check digits from an 8-digit root and branch number. */
export function makeCnpj(root: string, branch = "0001"): string {
  const base = `${root}${branch}`;
  const d1 = digit(base, W1);
  const d2 = digit(`${base}${d1}`, W2);
  return `${base}${d1}${d2}`;
}
