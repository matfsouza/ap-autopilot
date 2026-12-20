import { describe, expect, it } from "vitest";
import { seedInvoices } from "./data/seed";
import { renderDocument } from "./render-document";

describe("renderDocument", () => {
  it("escapes markup that arrives inside document fields", () => {
    const [invoice] = seedInvoices(Date.parse("2026-12-20T12:00:00Z"));
    if (!invoice) throw new Error("seed is empty");
    const svg = renderDocument({ ...invoice, supplierName: '<script>alert("x")</script>' });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&#60;SCRIPT&#62;");
  });
});
