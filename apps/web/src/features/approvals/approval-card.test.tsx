import { screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { invoiceDetail, people } from "@/test/fixtures";
import { renderWithQuery } from "@/test/render";
import { ApprovalCard } from "./approval-card";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#invoice">{children}</a>,
}));

const invoice = invoiceDetail();

describe("ApprovalCard", () => {
  it("lets the manager approve within the limit", () => {
    renderWithQuery(
      <ul>
        <ApprovalCard invoice={invoice} me={people.manager} outcome={null} onDecided={vi.fn()} />
      </ul>,
    );
    expect(screen.getByRole("button", { name: "Aprovar" })).toBeEnabled();
  });

  it("routes invoices above the limit to the director", () => {
    renderWithQuery(
      <ul>
        <ApprovalCard
          invoice={{ ...invoice, totalCentavos: 7_500_000 }}
          me={people.manager}
          outcome={null}
          onDecided={vi.fn()}
        />
      </ul>,
    );
    expect(screen.getByRole("button", { name: "Aprovar" })).toBeDisabled();
    expect(screen.getByText(/vai para a diretoria/)).toBeInTheDocument();
  });

  it("replaces the actions with a stamp once decided", () => {
    renderWithQuery(
      <ul>
        <ApprovalCard
          invoice={invoice}
          me={people.manager}
          outcome="approved"
          onDecided={vi.fn()}
        />
      </ul>,
    );
    expect(screen.queryByRole("button", { name: "Aprovar" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Aprovada");
  });
});
