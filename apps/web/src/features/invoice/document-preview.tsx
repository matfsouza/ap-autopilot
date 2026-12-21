import { ArrowSquareOut } from "@/components/icons";
import { useState, type ReactNode } from "react";
import { API_BASE } from "@/api/client";
import type { InvoiceDetail } from "@/api/types";
import { cn } from "@/lib/cn";
import { money } from "@/lib/format";
import { displayValue } from "./field-meta";

interface BoxProps {
  name: string;
  label: string;
  highlight: string | null;
  className?: string;
  mono?: boolean;
  children: ReactNode;
}

function Box({ name, label, highlight, className, mono, children }: BoxProps) {
  const lit = highlight === name;
  return (
    <div
      data-field={name}
      className={cn(
        "doc-box min-w-0 border-[#b9b3a6] px-2 pt-1 pb-1.5",
        lit && "doc-box-lit",
        className,
      )}
    >
      <div className="text-[0.5625rem] leading-3 font-bold tracking-[0.04em] text-[#5b574e] uppercase">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 wrap-break-word text-[#16140f] @[17rem]:truncate",
          mono ? "font-mono text-[0.75rem]" : "text-[0.8125rem] font-medium",
        )}
      >
        {children}
      </div>
    </div>
  );
}

async function openOriginal(id: string) {
  const response = await fetch(`${API_BASE}/invoices/${encodeURIComponent(id)}/document`, {
    credentials: "include",
  });
  if (!response.ok) return;
  const url = URL.createObjectURL(await response.blob());
  window.open(url, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function DocumentPreview({
  invoice,
  highlight,
}: {
  invoice: InvoiceDetail;
  highlight: string | null;
}) {
  const [opening, setOpening] = useState(false);
  const field = (name: string) => {
    const found = invoice.fields.find((candidate) => candidate.name === name);
    return found ? displayValue(found) : "—";
  };
  const hasField = (name: string) => invoice.fields.some((candidate) => candidate.name === name);
  const box = { highlight };

  return (
    <figure className="overflow-hidden rounded-lg border border-rule bg-sheet">
      <figcaption className="flex items-center justify-between border-b border-rule px-4 py-2.5">
        <span className="text-sm font-medium">
          {invoice.source === "nfe_xml"
            ? "DANFE gerado do XML"
            : hasField("chaveAcesso")
              ? "Lido do texto do PDF"
              : "PDF lido pelo modelo"}
        </span>
        <button
          type="button"
          disabled={opening}
          onClick={() => {
            setOpening(true);
            void openOriginal(invoice.id).finally(() => setOpening(false));
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-pen hover:underline disabled:opacity-60"
        >
          Abrir original
          <ArrowSquareOut size={12} aria-hidden />
        </button>
      </figcaption>

      <div className="bg-well p-3 sm:p-5">
        <div
          className={cn(
            "@container doc-paper mx-auto max-w-[36rem] bg-[#fbfaf6] p-3 text-[#16140f] shadow-float",
            invoice.source === "llm" && "doc-scan",
          )}
        >
          <div className="flex items-start justify-between border border-[#b9b3a6] px-2 py-1.5">
            <div>
              <div className="text-base leading-tight font-bold">DANFE</div>
              <div className="text-[0.5625rem] text-[#5b574e]">
                Documento auxiliar da nota fiscal eletrônica
              </div>
            </div>
            <div className="text-right font-mono text-[0.75rem]">
              <span
                data-field="number"
                className={cn("doc-inline", highlight === "number" && "doc-box-lit")}
              >
                Nº {invoice.number}
              </span>
              <br />
              <span
                data-field="series"
                className={cn("doc-inline", highlight === "series" && "doc-box-lit")}
              >
                SÉRIE {invoice.series ?? "—"}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 border-x @[17rem]:grid-cols-[1fr_11rem] border-b border-[#b9b3a6]">
            <Box
              name="supplierName"
              label="Emitente"
              className="border-b @[17rem]:border-r @[17rem]:border-b-0"
              {...box}
            >
              {field("supplierName")}
            </Box>
            <Box name="supplierCnpj" label="CNPJ" mono {...box}>
              {field("supplierCnpj")}
            </Box>
          </div>
          <div className="grid grid-cols-2 border-x @[17rem]:grid-cols-3 border-b border-[#b9b3a6]">
            <Box name="issueDate" label="Emissão" mono className="border-r" {...box}>
              {field("issueDate")}
            </Box>
            <Box name="dueDate" label="Vencimento" mono className="@[17rem]:border-r" {...box}>
              {field("dueDate")}
            </Box>
            <Box
              name="purchaseOrder"
              label="Pedido"
              mono
              className="col-span-2 border-t @[17rem]:col-span-1 @[17rem]:border-t-0"
              {...box}
            >
              {field("purchaseOrder")}
            </Box>
          </div>
          {hasField("chaveAcesso") ? (
            <div className="border-x border-b border-[#b9b3a6]">
              <Box name="chaveAcesso" label="Chave de acesso" mono {...box}>
                {field("chaveAcesso")}
              </Box>
            </div>
          ) : null}
          {hasField("linhaDigitavel") || !hasField("chaveAcesso") ? (
            <div className="border-x border-b border-[#b9b3a6]">
              <Box name="linhaDigitavel" label="Linha digitável do boleto" mono {...box}>
                {field("linhaDigitavel")}
              </Box>
            </div>
          ) : null}
          <div className="border-x border-b border-[#b9b3a6]">
            <Box name="totalCentavos" label="Valor total da nota" {...box}>
              <span className="tnum text-base font-bold">{money(invoice.totalCentavos)}</span>
            </Box>
          </div>
          <table className="mt-2 w-full text-[0.6875rem]">
            <thead>
              <tr className="border-b border-[#b9b3a6] text-left text-[0.5625rem] font-bold tracking-[0.04em] text-[#5b574e] uppercase">
                <th className="py-1 font-bold">Descrição</th>
                <th className="py-1 text-right font-bold">Qtd</th>
                <th className="py-1 text-right font-bold">Unit.</th>
                <th className="py-1 text-right font-bold">Total</th>
              </tr>
            </thead>
            <tbody className="tnum">
              {invoice.items.map((item, index) => (
                <tr key={index} className="border-b border-dotted border-[#cfc9bc]">
                  <td className="max-w-0 truncate py-1 pr-2">{item.description}</td>
                  <td className="py-1 text-right">{item.quantity}</td>
                  <td className="py-1 text-right">{money(item.unitPriceCentavos)}</td>
                  <td className="py-1 text-right">{money(item.totalCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </figure>
  );
}
