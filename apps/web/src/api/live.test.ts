import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { applyUpdate } from "./live";
import { keys } from "./queries";
import type { InvoiceSummary, Page } from "./types";

const summary = (id: string): InvoiceSummary => ({
  id,
  status: "received",
  supplierName: "Fornecedor",
  supplierCnpj: "11222333000181",
  number: "000.000.001",
  totalCentavos: 1000,
  dueDate: null,
  receivedAt: "2026-12-20T10:00:00Z",
  flags: [],
});

describe("applyUpdate", () => {
  it("patches the status inside every cached list without refetching", () => {
    const client = new QueryClient();
    client.setQueryData<Page<InvoiceSummary>>(keys.invoiceList({}), {
      items: [summary("a"), summary("b")],
      nextCursor: null,
    });
    client.setQueryData<Page<InvoiceSummary>>(keys.invoiceList({ q: "forn" }), {
      items: [summary("a")],
      nextCursor: null,
    });

    applyUpdate(client, { id: "a", status: "blocked", at: "2026-12-20T10:01:00Z" });

    expect(client.getQueryData<Page<InvoiceSummary>>(keys.invoiceList({}))?.items[0]?.status).toBe(
      "blocked",
    );
    expect(
      client.getQueryData<Page<InvoiceSummary>>(keys.invoiceList({ q: "forn" }))?.items[0]?.status,
    ).toBe("blocked");
  });
});
