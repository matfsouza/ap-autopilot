import { CHECK_CODES } from "@ap/domain/check-result";
import { describe, expect, it } from "vitest";
import { seedInvoices } from "@/mocks/data/seed";
import { CHECK_LABEL, FLAG_LABEL, checkLabel, flagLabel, isCheckCode } from "./checks";

describe("check labels", () => {
  it("has a label and a flag for every domain check code", () => {
    for (const code of CHECK_CODES) {
      expect(CHECK_LABEL[code]).toBeTruthy();
      expect(FLAG_LABEL[code]).toBeTruthy();
      expect(checkLabel(code)).not.toContain("_");
      expect(flagLabel(code)).not.toContain("_");
    }
  });

  it("labels real domain codes in Portuguese", () => {
    expect(checkLabel("boleto_beneficiary_mismatch")).toBe("Beneficiário do boleto");
    expect(flagLabel("boleto_beneficiary_mismatch")).toBe("Boleto de terceiro");
    expect(flagLabel("new_supplier")).toBe("Fornecedor novo");
    expect(flagLabel("pix_key_not_owned")).toBe("Chave Pix de terceiro");
  });

  it("falls back to a readable label for codes it does not know", () => {
    expect(isCheckCode("approval_limit")).toBe(false);
    expect(checkLabel("approval_limit")).toBe("Approval limit");
    expect(flagLabel("some-new_check")).toBe("Some new check");
    expect(flagLabel("")).toBe("Checagem");
    expect(flagLabel("___")).toBe("Checagem");
  });

  it("does not treat inherited object keys as known codes", () => {
    expect(isCheckCode("toString")).toBe(false);
    expect(checkLabel("constructor")).toBe("Constructor");
  });
});

describe("mock data", () => {
  it("only emits check codes the domain defines", () => {
    const invoices = seedInvoices(Date.parse("2026-12-20T12:00:00Z"));
    const codes = new Set(
      invoices.flatMap((invoice) => [
        ...invoice.flags,
        ...invoice.checks.map((check) => check.code),
      ]),
    );
    expect(codes.size).toBeGreaterThan(0);
    for (const code of codes) expect(isCheckCode(code), code).toBe(true);
  });
});
