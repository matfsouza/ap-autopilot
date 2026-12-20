import { queryOptions } from "@tanstack/react-query";
import { api } from "./client";
import type {
  AuditEvent,
  InvoiceDetail,
  InvoiceStatus,
  InvoiceSummary,
  Me,
  MetricsSummary,
  Page,
  Reconciliation,
} from "./types";

export interface InvoiceFilters {
  status?: InvoiceStatus | undefined;
  q?: string | undefined;
}

export const keys = {
  me: ["me"] as const,
  invoices: ["invoices"] as const,
  invoiceList: (filters: InvoiceFilters) => ["invoices", "list", filters] as const,
  invoice: (id: string) => ["invoices", "detail", id] as const,
  invoiceAudit: (id: string) => ["invoices", "audit", id] as const,
  metrics: ["metrics"] as const,
  reconciliations: ["reconciliations"] as const,
  auditVerify: ["audit", "verify"] as const,
};

export const meQuery = queryOptions({
  queryKey: keys.me,
  queryFn: ({ signal }) => api<Me>("/auth/me", { signal }),
  staleTime: 5 * 60_000,
  retry: false,
});

export const invoiceListQuery = (filters: InvoiceFilters) =>
  queryOptions({
    queryKey: keys.invoiceList(filters),
    queryFn: ({ signal }) =>
      api<Page<InvoiceSummary>>("/invoices", {
        query: { status: filters.status, q: filters.q, limit: 200 },
        signal,
      }),
    placeholderData: (previous) => previous,
  });

export const invoiceQuery = (id: string) =>
  queryOptions({
    queryKey: keys.invoice(id),
    queryFn: ({ signal }) => api<InvoiceDetail>(`/invoices/${encodeURIComponent(id)}`, { signal }),
  });

export const invoiceAuditQuery = (id: string) =>
  queryOptions({
    queryKey: keys.invoiceAudit(id),
    queryFn: ({ signal }) =>
      api<AuditEvent[]>(`/invoices/${encodeURIComponent(id)}/audit`, { signal }),
  });

export const metricsQuery = queryOptions({
  queryKey: keys.metrics,
  queryFn: ({ signal }) => api<MetricsSummary>("/metrics/summary", { signal }),
  refetchInterval: 60_000,
});

export const reconciliationsQuery = queryOptions({
  queryKey: keys.reconciliations,
  queryFn: ({ signal }) => api<Reconciliation[]>("/reconciliations", { signal }),
});
