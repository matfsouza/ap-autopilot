import type { MockInvoice } from "./data/seed";

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const money = (centavos: number) =>
  `${Math.trunc(centavos / 100).toLocaleString("pt-BR")},${String(centavos % 100).padStart(2, "0")}`;

const br = (value: string | null) => (value ? value.split("-").reverse().join("/") : "");

/** A stand-in for the original file: a DANFE-like SVG. Every value is escaped. */
export function renderDocument(invoice: MockInvoice): string {
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    value: string,
    size = 13,
  ) => `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#9a968c" stroke-width="1"/>
  <text x="${x + 6}" y="${y + 12}" font-size="8" fill="#555" font-weight="700">${escape(label)}</text>
  <text x="${x + 6}" y="${y + h - 9}" font-size="${size}" fill="#111">${escape(value)}</text>`;
  const rows = invoice.items
    .map(
      (item, index) => `
  <text x="26" y="${372 + index * 20}" font-size="11">${escape(item.description)}</text>
  <text x="380" y="${372 + index * 20}" font-size="11" text-anchor="end">${item.quantity.toLocaleString("pt-BR")}</text>
  <text x="470" y="${372 + index * 20}" font-size="11" text-anchor="end">${money(item.unitPriceCentavos)}</text>
  <text x="574" y="${372 + index * 20}" font-size="11" text-anchor="end">${money(item.totalCentavos)}</text>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" font-family="Helvetica, Arial, sans-serif">
  <rect width="600" height="600" fill="#fbfaf6"/>
  <text x="20" y="34" font-size="18" font-weight="700">DANFE</text>
  <text x="20" y="50" font-size="9" fill="#555">Documento auxiliar da nota fiscal eletrônica</text>
  <text x="580" y="34" font-size="12" text-anchor="end">Nº ${escape(invoice.number)}  SÉRIE ${escape(invoice.series ?? "")}</text>
  ${box(20, 66, 400, 44, "EMITENTE", invoice.supplierName.toUpperCase())}
  ${box(420, 66, 160, 44, "CNPJ", invoice.supplierCnpj)}
  ${box(20, 110, 190, 44, "EMISSÃO", br(invoice.issueDate))}
  ${box(210, 110, 210, 44, "VENCIMENTO", br(invoice.dueDate))}
  ${box(420, 110, 160, 44, "PEDIDO", invoice.purchaseOrder?.number ?? "—")}
  ${box(20, 154, 560, 44, "CHAVE DE ACESSO", invoice.chaveAcesso ?? "Documento sem chave (PDF)", 11)}
  ${box(20, 198, 560, 44, "LINHA DIGITÁVEL DO BOLETO", invoice.linhaDigitavel || "Sem boleto no documento", 11)}
  ${box(20, 242, 560, 52, "VALOR TOTAL DA NOTA", `R$ ${money(invoice.totalCentavos)}`, 18)}
  <text x="26" y="344" font-size="8" font-weight="700" fill="#555">DESCRIÇÃO DOS PRODUTOS / SERVIÇOS</text>
  <line x1="20" y1="352" x2="580" y2="352" stroke="#9a968c"/>
  ${rows}
</svg>`;
}
