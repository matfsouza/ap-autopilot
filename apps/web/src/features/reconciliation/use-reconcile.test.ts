import { describe, expect, it } from "vitest";
import { validateStatement } from "./use-reconcile";

describe("validateStatement", () => {
  it("accepts an ofx file of any case", () => {
    expect(validateStatement({ name: "Extrato-Dezembro.OFX", size: 4_000 })).toBeNull();
  });

  it("rejects other formats and oversized files", () => {
    expect(validateStatement({ name: "extrato.csv", size: 10 })).toMatch(/OFX/);
    expect(validateStatement({ name: "extrato.ofx", size: 3 * 1024 * 1024 })).toMatch(/2 MB/);
  });
});
