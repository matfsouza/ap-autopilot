import pino from "pino";
import { describe, expect, it } from "vitest";
import { InvoiceEventHub, type NotificationSource } from "./hub.js";

const TENANT_A = "0b4c6f2e-8a51-4d0e-9a4b-5d1f0f3e2a11";
const TENANT_B = "7d2a9c41-3e6b-4f8a-b1c2-9e0d4a5b6c7d";
const INVOICE = "5f1e2d3c-4b5a-4968-8776-655443322110";

class FakeSource implements NotificationSource {
  listens = 0;
  unlistens = 0;
  emit: (payload: string) => void = () => undefined;
  async listen(_channel: string, onMessage: (payload: string) => void) {
    this.listens++;
    this.emit = onMessage;
    return { unlisten: async () => void this.unlistens++ };
  }
}

const notification = (tenantId: string, status = "validated") =>
  JSON.stringify({ tenantId, id: INVOICE, status, at: "2026-12-20T12:00:00.5+00:00" });

describe("InvoiceEventHub", () => {
  it("delivers only to the tenant the change belongs to", async () => {
    const source = new FakeSource();
    const hub = new InvoiceEventHub(source, pino({ enabled: false }));
    const a: unknown[] = [];
    const b: unknown[] = [];
    await hub.subscribe(TENANT_A, (e) => a.push(e));
    await hub.subscribe(TENANT_B, (e) => b.push(e));
    source.emit(notification(TENANT_A));
    expect(a).toEqual([{ id: INVOICE, status: "validated", at: "2026-12-20T12:00:00.500Z" }]);
    expect(b).toEqual([]);
  });

  it("shares one LISTEN across subscribers and releases it on close", async () => {
    const source = new FakeSource();
    const hub = new InvoiceEventHub(source, pino({ enabled: false }));
    const off = await hub.subscribe(TENANT_A, () => undefined);
    await hub.subscribe(TENANT_A, () => undefined);
    expect(source.listens).toBe(1);
    expect(hub.subscribers).toBe(2);
    off();
    expect(hub.subscribers).toBe(1);
    await hub.close();
    expect(source.unlistens).toBe(1);
  });

  it("ignores payloads it does not understand", async () => {
    const source = new FakeSource();
    const hub = new InvoiceEventHub(source, pino({ enabled: false }));
    const seen: unknown[] = [];
    await hub.subscribe(TENANT_A, (e) => seen.push(e));
    source.emit("not json");
    source.emit(notification(TENANT_A, "teleported"));
    expect(seen).toEqual([]);
  });

  it("retries the LISTEN after a failed attempt", async () => {
    let calls = 0;
    const source: NotificationSource = {
      listen: async () => {
        calls++;
        if (calls === 1) throw new Error("connection refused");
        return { unlisten: async () => undefined };
      },
    };
    const hub = new InvoiceEventHub(source, pino({ enabled: false }));
    await expect(hub.subscribe(TENANT_A, () => undefined)).rejects.toThrow("connection refused");
    await expect(hub.subscribe(TENANT_A, () => undefined)).resolves.toBeTypeOf("function");
  });
});
