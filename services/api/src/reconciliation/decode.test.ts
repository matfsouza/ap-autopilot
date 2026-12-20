import { describe, expect, it } from "vitest";
import { decodeStatement } from "./decode.js";

describe("decodeStatement", () => {
  it("reads UTF-8", () => {
    expect(decodeStatement(Buffer.from("<OFX><NAME>Pagamento à vista</NAME>"))).toContain(
      "à vista",
    );
  });

  it("falls back to CP-1252 for older bank exports", () => {
    const latin = Buffer.from([
      ...Buffer.from("<OFX><NAME>Pagamento "),
      0xe0,
      ...Buffer.from(" vista"),
    ]);
    expect(decodeStatement(latin)).toContain("Pagamento à vista");
  });

  it("refuses files that are not OFX", () => {
    expect(decodeStatement(Buffer.from("%PDF-1.7"))).toBeNull();
  });
});
