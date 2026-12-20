import { describe, expect, it } from "vitest";
import { businessKey, invoiceColumnsFromFields } from "./invoice-columns.js";

const f = (name: string, value: unknown) => ({ name, value });

describe("invoiceColumnsFromFields", () => {
  it("maps fields to columns and normalizes the CNPJ", () => {
    const cols = invoiceColumnsFromFields(
      [
        f("supplier_cnpj", "11.222.333/0001-81"),
        f("invoice_number", "NF 123"),
        f("total_centavos", 1500),
        f("due_date", "2027-01-10"),
      ],
      null,
    );
    expect(cols).toMatchObject({
      supplierCnpj: "11222333000181",
      number: "NF 123",
      totalCentavos: 1500,
      dueDate: "2027-01-10",
    });
    expect(cols.businessKey).toBe("doc:11222333000181:123::1500");
  });

  it("drops values with the wrong shape instead of storing garbage", () => {
    const cols = invoiceColumnsFromFields(
      [f("total_centavos", 10.5), f("due_date", "10/01/2027"), f("series", 7)],
      null,
    );
    expect(cols).toMatchObject({
      totalCentavos: 0,
      dueDate: null,
      series: null,
      businessKey: null,
    });
  });

  it("has no business key without a valid CNPJ", () => {
    expect(
      businessKey(
        [f("supplier_cnpj", "11222333000180"), f("invoice_number", "1"), f("total_centavos", 1)],
        null,
      ),
    ).toBeNull();
  });
});
