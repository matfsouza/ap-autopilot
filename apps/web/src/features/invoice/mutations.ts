import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { keys } from "@/api/queries";
import type { InvoiceSummary } from "@/api/types";

function useInvalidate(id: string) {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: keys.invoice(id) }),
      client.invalidateQueries({ queryKey: [...keys.invoices, "list"] }),
      client.invalidateQueries({ queryKey: keys.invoiceAudit(id) }),
      client.invalidateQueries({ queryKey: keys.metrics }),
    ]);
}

export function useApprove(id: string, onDone?: () => void) {
  const invalidate = useInvalidate(id);
  return useMutation({
    mutationFn: (comment: string) =>
      api<InvoiceSummary>(`/invoices/${encodeURIComponent(id)}/approve`, {
        method: "POST",
        json: comment ? { comment } : {},
      }),
    onSuccess: () => {
      onDone?.();
      return invalidate();
    },
  });
}

export function useReject(id: string, onDone?: () => void) {
  const invalidate = useInvalidate(id);
  return useMutation({
    mutationFn: (reason: string) =>
      api<InvoiceSummary>(`/invoices/${encodeURIComponent(id)}/reject`, {
        method: "POST",
        json: { reason },
      }),
    onSuccess: () => {
      onDone?.();
      return invalidate();
    },
  });
}

export function useRetryPayment(id: string) {
  const invalidate = useInvalidate(id);
  return useMutation({
    mutationFn: () =>
      api<{ id: string; status: string }>(`/invoices/${encodeURIComponent(id)}/payment/retry`, {
        method: "POST",
      }),
    onSuccess: invalidate,
  });
}

export function useCorrectField(id: string) {
  const invalidate = useInvalidate(id);
  return useMutation({
    mutationFn: (change: { field: string; value: unknown }) =>
      api<unknown>(`/invoices/${encodeURIComponent(id)}/fields`, {
        method: "PATCH",
        json: change,
      }),
    onSuccess: invalidate,
  });
}
