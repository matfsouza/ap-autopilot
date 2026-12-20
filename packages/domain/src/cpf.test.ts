import { describe, expect, it } from "vitest";
import { isValidCpf, maskCpf, normalizeCpf } from "./cpf.js";

describe("isValidCpf", () => {
  it.each(["529.982.247-25", "52998224725", "111.444.777-35"])("accepts %s", (cpf) => {
    expect(isValidCpf(cpf)).toBe(true);
  });

  it.each(["529.982.247-24", "529.982.247-15", "111.111.111-11", "1234567890", "", "abcdefghijk"])(
    "rejects %j",
    (cpf) => {
      expect(isValidCpf(cpf)).toBe(false);
    },
  );
});

describe("maskCpf", () => {
  it("hides the first and last digits", () => {
    expect(maskCpf("529.982.247-25")).toBe("***.982.247-**");
  });

  it("does not leak anything when the input is not a CPF", () => {
    expect(maskCpf("joao@example.com")).toBe("***");
  });

  it("normalizes punctuation", () => {
    expect(normalizeCpf(" 529.982.247-25 ")).toBe("52998224725");
  });
});
