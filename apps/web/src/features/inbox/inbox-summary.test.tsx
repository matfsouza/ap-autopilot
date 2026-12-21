import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { InvoiceSummary } from "@/api/types";
import { InboxSummaryStrip } from "./inbox-summary";

const blocked: InvoiceSummary = {
  id: "1",
  status: "blocked",
  supplierName: "Fornecedor",
  supplierCnpj: "11222333000181",
  number: "1",
  totalCentavos: 9_000_00,
  dueDate: null,
  receivedAt: "2026-12-21T10:00:00Z",
  flags: [],
};

describe("InboxSummaryStrip", () => {
  it("filters by a status and clears it on a second click", async () => {
    const user = userEvent.setup();
    const onStatus = vi.fn();
    const { rerender } = render(
      <InboxSummaryStrip invoices={[blocked]} status={undefined} onStatus={onStatus} />,
    );
    const button = screen.getByRole("button", { name: /Bloqueadas/ });
    expect(button).toHaveTextContent("1");
    expect(button).toHaveTextContent("R$ 9.000,00");

    await user.click(button);
    expect(onStatus).toHaveBeenLastCalledWith("blocked");

    rerender(<InboxSummaryStrip invoices={[blocked]} status="blocked" onStatus={onStatus} />);
    expect(screen.getByRole("button", { name: /Bloqueadas/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(screen.getByRole("button", { name: /Bloqueadas/ }));
    expect(onStatus).toHaveBeenLastCalledWith(undefined);
  });

  it("shows placeholders while the list loads", () => {
    render(<InboxSummaryStrip invoices={undefined} status={undefined} onStatus={() => {}} />);
    expect(screen.getByRole("button", { name: /Em revisão/ })).toHaveTextContent("–");
  });
});
