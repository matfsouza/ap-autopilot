import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { API_BASE } from "./client";
import { keys } from "./queries";
import type { InvoiceSummary, InvoiceUpdatedEvent, Page } from "./types";

export type LiveState = "connecting" | "open" | "closed";

export interface ActivityEntry extends InvoiceUpdatedEvent {
  key: string;
}

const MAX_ACTIVITY = 30;

let state: LiveState = "connecting";
let activity: ActivityEntry[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function isUpdate(value: unknown): value is InvoiceUpdatedEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    "status" in value &&
    "at" in value &&
    typeof value.id === "string" &&
    typeof value.status === "string"
  );
}

let metricsTimer: number | undefined;

export function applyUpdate(client: QueryClient, event: InvoiceUpdatedEvent) {
  client.setQueriesData<Page<InvoiceSummary>>({ queryKey: [...keys.invoices, "list"] }, (page) =>
    page
      ? {
          ...page,
          items: page.items.map((item) =>
            item.id === event.id ? { ...item, status: event.status } : item,
          ),
        }
      : page,
  );
  void client.invalidateQueries({ queryKey: keys.invoice(event.id) });
  void client.invalidateQueries({ queryKey: keys.invoiceAudit(event.id) });
  const known = client
    .getQueriesData<Page<InvoiceSummary>>({ queryKey: [...keys.invoices, "list"] })
    .some(([, page]) => page?.items.some((item) => item.id === event.id));
  if (!known) void client.invalidateQueries({ queryKey: [...keys.invoices, "list"] });
  window.clearTimeout(metricsTimer);
  metricsTimer = window.setTimeout(
    () => void client.invalidateQueries({ queryKey: keys.metrics }),
    800,
  );
}

/** One EventSource for the whole app; events patch the query cache in place. */
export function useLiveEvents() {
  const client = useQueryClient();
  useEffect(() => {
    const source = new EventSource(`${API_BASE}/events`, { withCredentials: true });
    state = "connecting";
    notify();
    source.onopen = () => {
      state = "open";
      notify();
    };
    source.onerror = () => {
      state = source.readyState === EventSource.CLOSED ? "closed" : "connecting";
      notify();
    };
    source.addEventListener("invoice.updated", (message) => {
      let data: unknown;
      try {
        data = JSON.parse((message as MessageEvent<string>).data);
      } catch {
        return;
      }
      if (!isUpdate(data)) return;
      state = "open";
      activity = [{ ...data, key: `${data.id}:${data.status}:${data.at}` }, ...activity].slice(
        0,
        MAX_ACTIVITY,
      );
      notify();
      applyUpdate(client, data);
    });
    return () => source.close();
  }, [client]);
}

export function useLiveState(): LiveState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => "connecting",
  );
}

export function useActivity(): ActivityEntry[] {
  return useSyncExternalStore(
    subscribe,
    () => activity,
    () => activity,
  );
}
