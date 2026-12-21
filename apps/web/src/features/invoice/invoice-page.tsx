import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft } from "@/components/icons";
import { useState } from "react";
import { invoiceQuery } from "@/api/queries";
import type { InvoiceDetail } from "@/api/types";
import { Hint } from "@/components/hint";
import { Skeleton } from "@/components/skeleton";
import { StatusPill } from "@/components/status-pill";
import { useMe } from "@/features/auth/session";
import { IS_DEMO } from "@/lib/env";
import { cnpj, date, money } from "@/lib/format";
import { ChecksPanel } from "./checks-panel";
import { DecisionPanel } from "./decision-panel";
import { DocumentPreview } from "./document-preview";
import { FieldsPanel } from "./fields-panel";
import { PaymentPanel } from "./payment-panel";
import { TimelinePanel } from "./timeline-panel";

/** In the demo, only a PDF read for real carries its chave de acesso as a field. */
const readFromPdfText = (invoice: InvoiceDetail) =>
  invoice.fields.some((field) => field.name === "chaveAcesso");

const route = getRouteApi("/app/notas/$invoiceId");
const EDITABLE_STATUSES = new Set(["needs_review", "extracted", "validated", "pending_approval"]);

export function InvoicePage() {
  const { invoiceId } = route.useParams();
  const me = useMe();
  const { data: invoice, error } = useQuery(invoiceQuery(invoiceId));
  const [highlight, setHighlight] = useState<string | null>(null);

  if (error) throw error;

  return (
    <>
      <Link
        to="/notas"
        className="mb-4 inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 -ml-1.5 text-sm text-ink-2 transition-colors duration-100 hover:bg-well hover:text-ink"
      >
        <ArrowLeft size={14} aria-hidden />
        Notas
      </Link>

      {!invoice ? (
        <div className="space-y-4">
          <Skeleton className="h-8 w-full max-w-80" />
          <div className="grid gap-4 xl:grid-cols-2">
            <Skeleton className="h-[32rem]" />
            <Skeleton className="h-[32rem]" />
          </div>
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-semibold">{invoice.supplierName}</h1>
                <StatusPill status={invoice.status} />
              </div>
              <p className="tnum mt-1 text-ink-2">
                NF {invoice.number} · CNPJ {cnpj(invoice.supplierCnpj)}
                {invoice.purchaseOrder ? ` · pedido ${invoice.purchaseOrder.number}` : null}
              </p>
            </div>
            <dl className="flex gap-6 lg:text-right">
              <div>
                <dt className="text-xs text-ink-3">Vencimento</dt>
                <dd className="tnum font-medium">{date(invoice.dueDate)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Valor</dt>
                <dd className="font-serif text-2xl font-medium">{money(invoice.totalCentavos)}</dd>
              </div>
            </dl>
          </header>

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-4 xl:sticky xl:top-6">
              {IS_DEMO && invoice.source === "llm" ? (
                readFromPdfText(invoice) ? (
                  <Hint id="demo-pdf" label="Sobre a leitura">
                    Lido do texto do PDF, aqui no navegador: a chave de acesso dá emitente, número e
                    série; valor e vencimento vêm dos rótulos do DANFE. Os itens e as fotos, no
                    sistema completo, ficam com uma IA paga que roda à parte.
                  </Hint>
                ) : (
                  <Hint id="demo-ai" label="Sobre a leitura">
                    Simulado na demo: no sistema completo, uma IA paga, que roda à parte, lê PDF e
                    foto. Os campos desta nota foram inventados para mostrar o fluxo. Envie um XML
                    de NF-e para ver uma leitura de verdade.
                  </Hint>
                )
              ) : null}
              <DocumentPreview invoice={invoice} highlight={highlight} />
            </div>
            <div className="space-y-4">
              <DecisionPanel invoice={invoice} me={me} />
              <PaymentPanel invoice={invoice} me={me} />
              <FieldsPanel
                invoice={invoice}
                canEdit={EDITABLE_STATUSES.has(invoice.status)}
                onHighlight={setHighlight}
              />
              <ChecksPanel checks={invoice.checks} />
              <TimelinePanel invoice={invoice} />
            </div>
          </div>
        </>
      )}
    </>
  );
}
