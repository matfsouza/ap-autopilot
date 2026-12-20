import { describe, expect, it } from "vitest";
import { AuditChain } from "./audit-chain";

describe("AuditChain", () => {
  it("detects an edited event and recovers once it is restored", async () => {
    const chain = new AuditChain();
    for (const summary of ["NF 000.000.123 · recebida", "Aprovada · R$ 1.150,00", "Paga"]) {
      chain.append({
        invoiceId: "nf_1",
        actor: "sistema",
        type: "x",
        summary,
        at: "2026-12-20T10:00:00Z",
      });
    }
    await expect(chain.verify()).resolves.toEqual({ valid: true, checkedEvents: 3 });

    for (const seq of [1, 2, 3]) {
      const original = chain.events[seq - 1]?.summary ?? "";
      chain.tamper(seq);
      expect(chain.events[seq - 1]?.summary).not.toBe(original);
      await expect(chain.verify()).resolves.toMatchObject({ valid: false, brokenAt: seq });
      chain.restore(seq, original);
    }
    await expect(chain.verify()).resolves.toMatchObject({ valid: true });
  });
});
