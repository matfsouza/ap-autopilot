import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { STATUS, StatusPill } from "./status-pill";

describe("StatusPill", () => {
  it("has a Portuguese label for every status in the contract", () => {
    for (const { label } of Object.values(STATUS)) expect(label).not.toBe("");
    expect(Object.keys(STATUS)).toHaveLength(13);
  });

  it("renders the label as text", () => {
    render(<StatusPill status="blocked" />);
    expect(screen.getByText("Bloqueada")).toBeInTheDocument();
  });
});
