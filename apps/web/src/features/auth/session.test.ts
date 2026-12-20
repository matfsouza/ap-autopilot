import { describe, expect, it } from "vitest";
import type { Me } from "@/api/types";
import { canApprove } from "./session";

const person = (role: Me["role"], limit: number): Me => ({
  id: "u",
  name: "Teste",
  email: "t@demo.dev",
  role,
  approvalLimitCentavos: limit,
});

describe("canApprove", () => {
  it("never lets an analyst approve, whatever the amount", () => {
    expect(canApprove(person("analyst", 10_000_000), 100)).toBe(false);
  });

  it("allows a manager up to and including the limit", () => {
    const manager = person("manager", 5_000_000);
    expect(canApprove(manager, 5_000_000)).toBe(true);
    expect(canApprove(manager, 5_000_001)).toBe(false);
  });
});
