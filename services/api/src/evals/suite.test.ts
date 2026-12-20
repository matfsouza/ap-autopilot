import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { buildSuite } from "./suite.js";

const at = (iso: string) => new Date(iso);

describe("buildSuite", () => {
  it("turns each corrected invoice into one scenario with the final values", () => {
    const yaml = buildSuite([
      {
        invoiceId: "8b0e6f0a-0000-4000-8000-000000000001",
        supplierName: "Elétrica Paulista Ltda",
        number: "4102",
        document: "documents/abc.pdf",
        mime: "application/pdf",
        corrections: [
          {
            field: "total_centavos",
            previous: 78_780,
            corrected: 787_800,
            at: at("2026-12-20T10:00:00Z"),
          },
          {
            field: "due_date",
            previous: "2026-12-02",
            corrected: "2026-12-26",
            at: at("2026-12-20T10:01:00Z"),
          },
          {
            field: "total_centavos",
            previous: 787_800,
            corrected: 787_000,
            at: at("2026-12-20T10:02:00Z"),
          },
        ],
      },
    ]);
    expect(yaml.startsWith("# Written by")).toBe(true);
    const suite = parse(yaml) as {
      target: unknown;
      scenarios: { name: string; input: unknown; expect: unknown[] }[];
    };
    expect(suite.target).toEqual({ module: "../extractor-target.mjs" });
    expect(suite.scenarios).toEqual([
      {
        name: "eletrica-paulista-ltda 4102: due_date, total_centavos",
        input: { document: "documents/abc.pdf", mime: "application/pdf" },
        expect: [
          { field_equals: { path: "fields.due_date", value: "2026-12-26" } },
          { field_equals: { path: "fields.total_centavos", value: 787_000 } },
        ],
      },
    ]);
  });

  it("keeps string values that look like numbers as strings", () => {
    const yaml = buildSuite([
      {
        invoiceId: "8b0e6f0a-0000-4000-8000-000000000002",
        supplierName: "X",
        number: "1",
        document: "documents/x.pdf",
        mime: "application/pdf",
        corrections: [
          {
            field: "supplier_cnpj",
            previous: null,
            corrected: "06990590000123",
            at: at("2026-12-20T10:00:00Z"),
          },
        ],
      },
    ]);
    const suite = parse(yaml) as {
      scenarios: { expect: { field_equals: { value: unknown } }[] }[];
    };
    expect(suite.scenarios[0]?.expect[0]?.field_equals.value).toBe("06990590000123");
  });
});
