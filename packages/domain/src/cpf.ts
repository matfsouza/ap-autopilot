export function normalizeCpf(input: string): string {
  return input.replace(/[.\-\s]/g, "");
}

function digit(base: string): number {
  let sum = 0;
  for (let i = 0; i < base.length; i++) {
    sum += Number(base[i]) * (base.length + 1 - i);
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

export function isValidCpf(input: string): boolean {
  const cpf = normalizeCpf(input);
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const first = digit(cpf.slice(0, 9));
  const second = digit(cpf.slice(0, 9) + String(first));
  return cpf.endsWith(`${first}${second}`);
}

/** "123.456.789-09" → "***.456.789-**", the masking used by gov.br, for logs. */
export function maskCpf(input: string): string {
  const cpf = normalizeCpf(input);
  if (!/^\d{11}$/.test(cpf)) return "***";
  return `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;
}
