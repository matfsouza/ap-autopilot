import type { AuditEvent, AuditVerification } from "@/api/types";

const encoder = new TextEncoder();
export const GENESIS = "0".repeat(64);

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Body = Omit<AuditEvent, "hash" | "prevHash" | "seq"> & { invoiceId: string | null };

function canonical(seq: number, prevHash: string, body: Body): string {
  return JSON.stringify([
    seq,
    prevHash,
    body.at,
    body.actor,
    body.type,
    body.summary,
    body.invoiceId,
  ]);
}

export interface ChainEvent extends AuditEvent {
  invoiceId: string | null;
}

/** Append-only, hash-chained log. Same idea as the API: each hash covers the previous one. */
export class AuditChain {
  readonly events: ChainEvent[] = [];
  private tail = Promise.resolve();

  append(body: Body): Promise<void> {
    this.tail = this.tail.then(async () => {
      const seq = this.events.length + 1;
      const prevHash = this.events.at(-1)?.hash ?? GENESIS;
      const hash = await sha256(canonical(seq, prevHash, body));
      this.events.push({ ...body, seq, prevHash, hash });
    });
    return this.tail;
  }

  async verify(): Promise<AuditVerification> {
    await this.tail;
    let prevHash = GENESIS;
    for (const event of this.events) {
      const expected = await sha256(canonical(event.seq, prevHash, event));
      if (event.prevHash !== prevHash || event.hash !== expected) {
        return { valid: false, checkedEvents: event.seq, brokenAt: event.seq };
      }
      prevHash = event.hash;
    }
    return { valid: true, checkedEvents: this.events.length };
  }

  /** Demo only: edit a past event in place, the way an attacker with database access would. */
  tamper(seq: number): ChainEvent | undefined {
    const event = this.events[seq - 1];
    if (!event) return undefined;
    const money = /R\$ [\d.]+,\d{2}/;
    const edited = money.test(event.summary)
      ? event.summary.replace(money, "R$ 1,00")
      : event.summary.replace(/^NF [\d.]+/, "NF 000.000.001");
    event.summary = edited === event.summary ? `${edited} (editado)` : edited;
    return event;
  }

  restore(seq: number, summary: string) {
    const event = this.events[seq - 1];
    if (event) event.summary = summary;
  }
}
