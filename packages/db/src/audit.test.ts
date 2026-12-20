import { describe, expect, it } from "vitest";
import { canonicalJson, GENESIS_HASH, hashEvent, verifyChain, type ChainedEvent } from "./audit.js";

function chain(n: number): ChainedEvent[] {
  const events: ChainedEvent[] = [];
  let prev = GENESIS_HASH;
  for (let seq = 1; seq <= n; seq++) {
    const base = {
      tenantId: "t",
      seq,
      invoiceId: null,
      type: "invoice.updated",
      actor: "system",
      payload: { status: "paid", amount: seq * 100 },
      occurredAt: new Date(Date.UTC(2026, 11, 20, 12, seq)),
    };
    const hash = hashEvent(prev, base);
    events.push({ ...base, prevHash: prev, hash });
    prev = hash;
  }
  return events;
}

describe("canonicalJson", () => {
  it("sorts keys at every depth so equal objects hash the same", () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[1,{"y":2,"z":1}]},"b":1}',
    );
  });

  it("drops undefined values and serialises dates as ISO strings", () => {
    expect(canonicalJson({ a: undefined, at: new Date("2026-01-01T00:00:00Z") })).toBe(
      '{"at":"2026-01-01T00:00:00.000Z"}',
    );
  });
});

describe("verifyChain", () => {
  it("accepts an untouched chain", () => {
    expect(verifyChain(chain(5))).toEqual({ valid: true, checkedEvents: 5 });
  });

  it("detects an edited payload and says where", () => {
    const events = chain(5);
    const third = events[2];
    if (!third) throw new Error("fixture");
    events[2] = { ...third, payload: { status: "paid", amount: 1 } };
    expect(verifyChain(events)).toEqual({ valid: false, checkedEvents: 2, brokenAt: 3 });
  });

  it("detects a deleted event", () => {
    const events = chain(4);
    events.splice(1, 1);
    expect(verifyChain(events)).toMatchObject({ valid: false, brokenAt: 3 });
  });

  it("detects a recomputed hash that no longer links to the next event", () => {
    const events = chain(3);
    const first = events[0];
    if (!first) throw new Error("fixture");
    const forged = {
      tenantId: first.tenantId,
      seq: first.seq,
      invoiceId: first.invoiceId,
      type: first.type,
      actor: "mallory",
      payload: first.payload,
      occurredAt: first.occurredAt,
    };
    events[0] = { ...forged, prevHash: GENESIS_HASH, hash: hashEvent(GENESIS_HASH, forged) };
    expect(verifyChain(events)).toMatchObject({ valid: false, brokenAt: 2 });
  });
});
