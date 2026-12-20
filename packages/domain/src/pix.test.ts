import { describe, expect, it } from "vitest";
import { classifyPixKey, pixKeyBelongsTo } from "./pix.js";

describe("classifyPixKey", () => {
  it.each([
    ["529.982.247-25", "cpf", "52998224725"],
    ["11.222.333/0001-81", "cnpj", "11222333000181"],
    ["12.ABC.345/01DE-35", "cnpj", "12ABC34501DE35"],
    ["Financeiro@Fornecedor.com.br", "email", "financeiro@fornecedor.com.br"],
    ["+55 11 98765-4321", "phone", "+5511987654321"],
    ["+55 (11) 3456-7890", "phone", "+551134567890"],
    ["123E4567-E89B-42D3-A456-426614174000", "evp", "123e4567-e89b-42d3-a456-426614174000"],
  ])("classifies %j as %s", (key, type, value) => {
    expect(classifyPixKey(key)).toEqual({ type, value });
  });

  it.each([
    ["a phone without +55", "11987654321"],
    ["a foreign phone", "+14155550100"],
    ["a phone with DDD 00", "+55 00 98765-4321"],
    ["a mobile without the leading 9", "+55 11 88765-4321"],
    ["a CPF with a wrong digit", "529.982.247-24"],
    ["a CNPJ with a wrong digit", "11.222.333/0001-80"],
    ["an e-mail without domain", "financeiro@"],
    ["an e-mail longer than 77 characters", `${"a".repeat(70)}@exemplo.com`],
    ["an e-mail with spaces", "fin anceiro@exemplo.com"],
    ["a script tag", "<script>alert(1)</script>"],
    ["an empty string", ""],
    ["a UUID with a missing group", "123e4567-e89b-42d3-426614174000"],
  ])("rejects %s", (_reason, key) => {
    expect(classifyPixKey(key).type).toBe("invalid");
  });
});

describe("pixKeyBelongsTo", () => {
  const supplier = "11.222.333/0001-81";

  it("owns a CNPJ key with the same CNPJ", () => {
    expect(pixKeyBelongsTo("11222333000181", supplier)).toBe("owned");
  });

  it("owns a CNPJ key of another branch of the same company", () => {
    expect(pixKeyBelongsTo("11.222.333/0002-62", supplier)).toBe("owned");
  });

  it("does not own a CNPJ key of another company", () => {
    expect(pixKeyBelongsTo("45.997.418/0001-53", supplier)).toBe("not_owned");
  });

  it("cannot tell for e-mail, phone, EVP or CPF keys without a DICT lookup", () => {
    for (const key of ["fin@fornecedor.com.br", "+5511987654321", "529.982.247-25"]) {
      expect(pixKeyBelongsTo(key, supplier)).toBe("unknown");
    }
  });

  it("uses the document the DICT returned", () => {
    expect(pixKeyBelongsTo("fin@fornecedor.com.br", supplier, "11222333000181")).toBe("owned");
    expect(pixKeyBelongsTo("fin@fornecedor.com.br", supplier, "45997418000153")).toBe("not_owned");
    expect(pixKeyBelongsTo("+5511987654321", supplier, "529.982.247-25")).toBe("not_owned");
  });

  it("refuses invalid keys and invalid supplier CNPJs", () => {
    expect(pixKeyBelongsTo("not a key", supplier)).toBe("not_owned");
    expect(pixKeyBelongsTo("11222333000181", "11222333000180")).toBe("not_owned");
  });
});
