import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import { InvoiceStatusSchema } from "../invoices/schemas.js";

export const INVOICE_CHANNEL = "invoice_status";

const NotificationSchema = z.object({
  tenantId: z.uuid(),
  id: z.uuid(),
  status: InvoiceStatusSchema,
  at: z.string().transform((at) => new Date(at).toISOString()),
});

export interface InvoiceUpdated {
  id: string;
  status: z.infer<typeof InvoiceStatusSchema>;
  at: string;
}

export interface NotificationSource {
  listen(
    channel: string,
    onMessage: (payload: string) => void,
  ): Promise<{ unlisten(): Promise<void> }>;
}

type Listener = (event: InvoiceUpdated) => void;

/**
 * One LISTEN connection per process, fanned out to SSE clients by tenant.
 * The connection opens with the first subscriber, not at boot, so a replica
 * that never serves /events never holds one.
 */
export class InvoiceEventHub {
  readonly #byTenant = new Map<string, Set<Listener>>();
  #listening: Promise<{ unlisten(): Promise<void> }> | null = null;

  constructor(
    private readonly source: NotificationSource,
    private readonly log: FastifyBaseLogger,
  ) {}

  async subscribe(tenantId: string, listener: Listener): Promise<() => void> {
    this.#listening ??= this.source.listen(INVOICE_CHANNEL, (payload) => this.#dispatch(payload));
    try {
      await this.#listening;
    } catch (error) {
      this.#listening = null;
      throw error;
    }
    const listeners = this.#byTenant.get(tenantId) ?? new Set<Listener>();
    listeners.add(listener);
    this.#byTenant.set(tenantId, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.#byTenant.delete(tenantId);
    };
  }

  get subscribers(): number {
    let total = 0;
    for (const set of this.#byTenant.values()) total += set.size;
    return total;
  }

  async close(): Promise<void> {
    this.#byTenant.clear();
    const listening = this.#listening;
    this.#listening = null;
    if (listening) await (await listening).unlisten().catch(() => undefined);
  }

  #dispatch(payload: string) {
    let parsed: z.infer<typeof NotificationSchema>;
    try {
      parsed = NotificationSchema.parse(JSON.parse(payload));
    } catch {
      this.log.warn({ channel: INVOICE_CHANNEL }, "ignored malformed notification");
      return;
    }
    const { tenantId, ...event } = parsed;
    for (const listener of this.#byTenant.get(tenantId) ?? []) listener(event);
  }
}
