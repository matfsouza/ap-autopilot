import { describe, expect, it } from "vitest";
import { validateFile } from "./upload";

describe("validateFile", () => {
  it("accepts the formats the api reads", () => {
    for (const name of ["nota.xml", "boleto.PDF", "foto.jpg", "scan.jpeg", "print.png"]) {
      expect(validateFile({ name, size: 1000 })).toBeNull();
    }
  });

  it("explains what is wrong with everything else", () => {
    expect(validateFile({ name: "planilha.xlsx", size: 1000 })).toMatch(/Formato/);
    expect(validateFile({ name: "nota.xml", size: 0 })).toMatch(/vazio/);
    expect(validateFile({ name: "nota.pdf", size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
  });

  it("does not trust a double extension", () => {
    expect(validateFile({ name: "nota.pdf.exe", size: 10 })).not.toBeNull();
  });
});
