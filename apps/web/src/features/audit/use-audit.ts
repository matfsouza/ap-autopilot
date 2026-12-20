import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { keys } from "@/api/queries";
import type { AuditEvent, AuditVerification } from "@/api/types";

export const auditEventsQuery = queryOptions({
  queryKey: ["audit", "events"] as const,
  queryFn: ({ signal }) => api<AuditEvent[]>("/audit/events", { query: { limit: 80 }, signal }),
  refetchInterval: 15_000,
});

export function useVerify() {
  return useMutation({
    mutationKey: keys.auditVerify,
    mutationFn: () => api<AuditVerification>("/audit/verify"),
  });
}

export interface Tampered {
  seq: number;
  original: string;
}

export function useTamper() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: auditEventsQuery.queryKey });
  const tamper = useMutation({
    mutationFn: () => api<Tampered>("/demo/tamper", { method: "POST" }),
    onSuccess: refresh,
  });
  const restore = useMutation({
    mutationFn: (entry: Tampered) => api<unknown>("/demo/restore", { method: "POST", json: entry }),
    onSuccess: refresh,
  });
  return { tamper, restore };
}
