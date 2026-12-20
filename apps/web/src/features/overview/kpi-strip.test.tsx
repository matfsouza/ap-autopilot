import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MetricsSummary } from "@/api/types";
import { KpiStrip } from "./kpi-strip";
import { WeekChart } from "./week-chart";

const metrics: MetricsSummary = {
  byStatus: { blocked: 2 },
  autoApprovalRate: 0.734,
  medianProcessingSeconds: 7.4,
  fraudBlocked: 2,
  hoursSaved: 12.5,
  llmCostUsd: 0.14,
  last7Days: [
    { date: "2026-12-19", received: 20, approved: 15, blocked: 1 },
    { date: "2026-12-20", received: 23, approved: 18, blocked: 1 },
  ],
};

describe("KpiStrip", () => {
  it("shows today's volume against yesterday and the money held by blocks", () => {
    render(
      <KpiStrip
        metrics={metrics}
        invoices={[
          {
            id: "a",
            status: "blocked",
            supplierName: "X",
            supplierCnpj: "11222333000181",
            number: "1",
            totalCentavos: 1_234_500,
            dueDate: null,
            receivedAt: "2026-12-20T10:00:00Z",
            flags: ["boleto_beneficiary_mismatch"],
          },
        ]}
      />,
    );
    expect(screen.getByText("23")).toBeInTheDocument();
    expect(screen.getByText("+3 em relação a ontem")).toBeInTheDocument();
    expect(screen.getByText("73,4%")).toBeInTheDocument();
    expect(screen.getByText("R$ 12.345,00 retidos")).toBeInTheDocument();
  });

  it("renders placeholders while metrics load", () => {
    const { container } = render(<KpiStrip metrics={undefined} invoices={[]} />);
    expect(container.querySelectorAll(".skeleton").length).toBeGreaterThan(0);
  });
});

describe("WeekChart", () => {
  it("describes every day for screen readers", () => {
    render(<WeekChart days={metrics.last7Days} />);
    expect(screen.getByRole("img").textContent).toContain(
      "23 recebidas, 18 aprovadas, 1 bloqueadas",
    );
  });
});
