import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithQuery } from "@/test/render";
import { invoiceDetail, people } from "@/test/fixtures";
import { DecisionPanel } from "./decision-panel";

const approveButton = () => screen.getByRole("button", { name: "Aprovar" });
const rejectButton = () => screen.getByRole("button", { name: "Rejeitar" });

describe("DecisionPanel", () => {
  it("lets a manager approve within the limit", () => {
    renderWithQuery(<DecisionPanel invoice={invoiceDetail()} me={people.manager} />);
    expect(approveButton()).toBeEnabled();
    expect(rejectButton()).toBeEnabled();
  });

  it("explains why an analyst cannot approve", () => {
    renderWithQuery(<DecisionPanel invoice={invoiceDetail()} me={people.analyst} />);
    expect(approveButton()).toBeDisabled();
    expect(rejectButton()).toBeDisabled();
    expect(screen.getByText(/A aprovação fica com gestão ou diretoria/)).toBeInTheDocument();
  });

  it("sends invoices above the manager's limit to the director", () => {
    const big = invoiceDetail({ totalCentavos: 9_000_000 });
    renderWithQuery(<DecisionPanel invoice={big} me={people.manager} />);
    expect(approveButton()).toBeDisabled();
    expect(screen.getByText(/Acima da sua alçada \(até R\$ 50\.000,00\)/)).toBeInTheDocument();
  });

  it("only allows rejecting a blocked invoice and shows why it was blocked", () => {
    const blocked = invoiceDetail({
      status: "blocked",
      decision: "block",
      checks: [
        {
          code: "boleto_beneficiary_mismatch",
          passed: false,
          severity: "block",
          reason: "Beneficiário do boleto é R. Alves Intermediações ME, não o fornecedor",
        },
      ],
    });
    renderWithQuery(<DecisionPanel invoice={blocked} me={people.director} />);
    expect(approveButton()).toBeDisabled();
    expect(rejectButton()).toBeEnabled();
    expect(screen.getByText(/R\. Alves Intermediações/)).toBeInTheDocument();
  });

  it("hides the actions once the invoice has moved on", () => {
    renderWithQuery(
      <DecisionPanel invoice={invoiceDetail({ status: "paid" })} me={people.director} />,
    );
    expect(screen.queryByRole("button", { name: "Aprovar" })).not.toBeInTheDocument();
  });
});
