import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  GENESIS_HASH,
  appendAuditEvent,
  verifyAuditChain,
  type AuditEvent,
  type AuditEventInput,
} from "./audit.js";

const sha256 = (input: string): string => createHash("sha256").update(input).digest("hex");

const inputs: AuditEventInput[] = [
  {
    tenantId: "t1",
    actor: "system",
    action: "invoice.received",
    at: "2026-12-20T10:00:00Z",
    subjectId: "inv-1",
  },
  {
    tenantId: "t1",
    actor: "system",
    action: "invoice.validated",
    at: "2026-12-20T10:00:03Z",
    subjectId: "inv-1",
    data: { checks: 9 },
  },
  {
    tenantId: "t1",
    actor: "user:marcos",
    action: "invoice.approved",
    at: "2026-12-20T11:30:00Z",
    subjectId: "inv-1",
    data: { amount: 115_000 },
  },
];

function at<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error(`no item at ${index}`);
  return item;
}

function chain(): AuditEvent[] {
  const events: AuditEvent[] = [];
  for (const input of inputs) events.push(appendAuditEvent(events.at(-1) ?? null, input, sha256));
  return events;
}

describe("appendAuditEvent", () => {
  it("starts from the genesis hash and links each event to the previous one", () => {
    const events = chain();
    expect(events[0]).toMatchObject({ seq: 0, prevHash: GENESIS_HASH });
    expect(events[1]?.prevHash).toBe(events[0]?.hash);
    expect(events[2]?.seq).toBe(2);
    expect(events.every((event) => /^[0-9a-f]{64}$/.test(event.hash))).toBe(true);
  });

  it("is deterministic", () => {
    expect(chain()).toEqual(chain());
  });

  it("does not depend on the key order of the data", () => {
    const a = appendAuditEvent(null, { ...at(inputs, 0), data: { x: 1, y: 2 } }, sha256);
    const b = appendAuditEvent(null, { ...at(inputs, 0), data: { y: 2, x: 1 } }, sha256);
    expect(a.hash).toBe(b.hash);
  });
});

describe("verifyAuditChain", () => {
  it("accepts an untouched chain and returns its head", () => {
    const events = chain();
    expect(verifyAuditChain(events, sha256)).toEqual({
      valid: true,
      count: 3,
      head: events[2]?.hash,
    });
    expect(verifyAuditChain([], sha256)).toEqual({ valid: true, count: 0, head: GENESIS_HASH });
  });

  it("detects an edited amount", () => {
    const events = chain();
    events[2] = { ...at(events, 2), data: { amount: 15_000 } };
    expect(verifyAuditChain(events, sha256)).toEqual({
      valid: false,
      brokenAt: 2,
      reason: "hash_mismatch",
    });
  });

  it("detects a changed actor even when the attacker recomputes that event's hash", () => {
    const events = chain();
    const forged = appendAuditEvent(
      at(events, 0),
      { ...at(inputs, 1), actor: "user:rafa" },
      sha256,
    );
    events[1] = forged;
    expect(verifyAuditChain(events, sha256)).toMatchObject({
      valid: false,
      brokenAt: 2,
      reason: "prev_hash_mismatch",
    });
  });

  it("detects a deleted event in the middle", () => {
    const events = chain();
    events.splice(1, 1);
    expect(verifyAuditChain(events, sha256)).toMatchObject({
      valid: false,
      brokenAt: 1,
      reason: "sequence_gap",
    });
  });

  it("detects reordered events", () => {
    const events = chain();
    const reordered = [at(events, 0), at(events, 2), at(events, 1)];
    expect(verifyAuditChain(reordered, sha256).valid).toBe(false);
  });

  it("detects a renumbered chain after a deletion", () => {
    const events = chain();
    const renumbered = [at(events, 0), { ...at(events, 2), seq: 1 }];
    expect(verifyAuditChain(renumbered, sha256)).toMatchObject({
      valid: false,
      reason: "prev_hash_mismatch",
    });
  });

  it("detects a fully rewritten chain only through the stored head", () => {
    const original = chain();
    const rewritten: AuditEvent[] = [];
    for (const input of inputs.slice(0, 2))
      rewritten.push(appendAuditEvent(rewritten.at(-1) ?? null, input, sha256));
    expect(verifyAuditChain(rewritten, sha256).valid).toBe(true);
    expect(verifyAuditChain(rewritten, sha256, { expectedHead: at(original, 2).hash })).toEqual({
      valid: false,
      brokenAt: 2,
      reason: "head_mismatch",
    });
    expect(verifyAuditChain(original, sha256, { expectedHead: at(original, 2).hash }).valid).toBe(
      true,
    );
  });

  it("detects a field added to an event", () => {
    const events = chain();
    events[0] = { ...at(events, 0), subjectId: "inv-2" };
    expect(verifyAuditChain(events, sha256)).toMatchObject({
      valid: false,
      brokenAt: 0,
      reason: "hash_mismatch",
    });
  });
});
