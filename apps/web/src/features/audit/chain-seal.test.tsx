import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChainSeal } from "./chain-seal";

describe("ChainSeal", () => {
  it("starts unverified", () => {
    render(<ChainSeal result={undefined} checking={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("não verificada");
  });

  it("reports how many events were checked", () => {
    render(<ChainSeal result={{ valid: true, checkedEvents: 1204 }} checking={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("1.204 eventos conferidos");
  });

  it("points at the first broken event", () => {
    render(
      <ChainSeal result={{ valid: false, checkedEvents: 87, brokenAt: 87 }} checking={false} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("adulterada no evento #87");
  });
});
