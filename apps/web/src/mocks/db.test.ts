import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";

beforeAll(() => db.init());

function settle(id: string) {
  for (let step = 0; step < 6; step += 1) {
    const invoice = db.find(id);
    if (!invoice || !db.inFlight().includes(invoice)) break;
    db.step(invoice);
  }
  return db.find(id);
}

describe("demo database lifecycle", () => {
  it("blocks an uploaded boleto paid to a third party", () => {
    const received = db.receive({ scenario: "boleto_fraud", fileName: "boleto-golpe.pdf" });
    expect(received.status).toBe("received");
    const settled = settle(received.id);
    expect(settled?.status).toBe("blocked");
    expect(db.inFlight()).not.toContain(settled);
  });

  it("leaves no uploaded invoice stuck after validation", () => {
    const ids = Array.from({ length: 12 }, () => db.receive().id);
    const statuses = ids.map((id) => settle(id)?.status);
    expect(statuses).not.toContain("validated");
  });
});
