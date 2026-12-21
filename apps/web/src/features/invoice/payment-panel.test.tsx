import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Payment } from "@/api/types";
import { renderWithQuery } from "@/test/render";
import { invoiceDetail, people } from "@/test/fixtures";
import { PaymentPanel } from "./payment-panel";

const payment = (overrides: Partial<Payment> = {}): Payment => ({
  scheduledFor: "2026-12-22",
  status: "paid",
  paidAt: "2026-12-22T13:05:00Z",
  method: "pix",
  provider: "starkbank",
  providerPaymentId: "5412038532661248",
  attempt: 1,
  failedAt: null,
  failureReason: null,
  ...overrides,
});

const resend = () => screen.queryByRole("button", { name: "Mandar pagamento de novo" });

describe("PaymentPanel", () => {
  it("shows how the invoice was paid and the provider's reference", () => {
    renderWithQuery(
      <PaymentPanel
        invoice={invoiceDetail({ status: "paid", payment: payment() })}
        me={people.manager}
      />,
    );
    expect(screen.getByText("Pago")).toBeInTheDocument();
    expect(screen.getByText("Pix para a conta do fornecedor")).toBeInTheDocument();
    expect(screen.getByText("Stark Bank")).toBeInTheDocument();
    expect(screen.getByText("5412038532661248")).toBeInTheDocument();
    expect(resend()).not.toBeInTheDocument();
  });

  it("says when the payment is with the bank and not confirmed yet", () => {
    const sent = payment({ status: "processing", paidAt: null, provider: "fake" });
    renderWithQuery(
      <PaymentPanel
        invoice={invoiceDetail({ status: "scheduled", payment: sent })}
        me={people.manager}
      />,
    );
    expect(screen.getByText("No banco")).toBeInTheDocument();
    expect(screen.getByText("Simulado (sem dinheiro real)")).toBeInTheDocument();
  });

  it("explains a refused payment and lets an approver send it again", () => {
    const failed = payment({
      status: "failed",
      paidAt: null,
      failedAt: "2026-12-22T13:06:00Z",
      failureReason: "Receiver account is closed",
    });
    renderWithQuery(
      <PaymentPanel
        invoice={invoiceDetail({ status: "payment_failed", payment: failed })}
        me={people.manager}
      />,
    );
    expect(screen.getByText("Recusado")).toBeInTheDocument();
    expect(screen.getByText("Receiver account is closed")).toBeInTheDocument();
    expect(resend()).toBeEnabled();
  });

  it("keeps analysts and people below the amount from resending", () => {
    const failed = payment({ status: "failed", paidAt: null, failureReason: "x" });
    const { unmount } = renderWithQuery(
      <PaymentPanel
        invoice={invoiceDetail({ status: "payment_failed", payment: failed })}
        me={people.analyst}
      />,
    );
    expect(resend()).toBeDisabled();
    unmount();
    renderWithQuery(
      <PaymentPanel
        invoice={invoiceDetail({
          status: "payment_failed",
          payment: failed,
          totalCentavos: 9_000_000,
        })}
        me={people.manager}
      />,
    );
    expect(resend()).toBeDisabled();
    expect(screen.getByText(/Quem reenvia é a diretoria/)).toBeInTheDocument();
  });

  it("renders nothing before a payment exists", () => {
    const { container } = renderWithQuery(
      <PaymentPanel invoice={invoiceDetail()} me={people.manager} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
