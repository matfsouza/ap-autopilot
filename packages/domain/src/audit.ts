import { canonicalJson, type JsonValue } from "./canonical-json.js";

export * from "./canonical-json.js";

/** Hex SHA-256 in production. Injected so this package stays free of node:crypto. */
export type HashFn = (input: string) => string;

export const GENESIS_HASH = "0".repeat(64);

export interface AuditEventInput {
  readonly tenantId: string;
  readonly actor: string;
  readonly action: string;
  readonly at: string;
  readonly subjectId?: string;
  readonly data?: JsonValue;
}

export interface AuditEvent extends AuditEventInput {
  readonly seq: number;
  readonly prevHash: string;
  readonly hash: string;
}

export type AuditChainResult =
  | { readonly valid: true; readonly count: number; readonly head: string }
  | {
      readonly valid: false;
      readonly brokenAt: number;
      readonly reason: "sequence_gap" | "prev_hash_mismatch" | "hash_mismatch" | "head_mismatch";
    };

function hashOf(event: Omit<AuditEvent, "hash">, hashFn: HashFn): string {
  const body = {
    tenantId: event.tenantId,
    actor: event.actor,
    action: event.action,
    at: event.at,
    subjectId: event.subjectId,
    data: event.data,
    seq: event.seq,
    prevHash: event.prevHash,
  };
  return hashFn(event.prevHash + canonicalJson(body));
}

export function appendAuditEvent(
  prev: AuditEvent | null,
  event: AuditEventInput,
  hashFn: HashFn,
): AuditEvent {
  const unhashed = { ...event, seq: prev ? prev.seq + 1 : 0, prevHash: prev?.hash ?? GENESIS_HASH };
  return { ...unhashed, hash: hashOf(unhashed, hashFn) };
}

export interface VerifyAuditOptions {
  /**
   * The last hash stored somewhere the database admin cannot rewrite (a signed checkpoint,
   * object storage with retention). Without it, deleting the newest events goes unnoticed.
   */
  readonly expectedHead?: string;
}

export function verifyAuditChain(
  events: readonly AuditEvent[],
  hashFn: HashFn,
  options: VerifyAuditOptions = {},
): AuditChainResult {
  let prevHash = GENESIS_HASH;
  for (const [index, event] of events.entries()) {
    if (event.seq !== index) return { valid: false, brokenAt: index, reason: "sequence_gap" };
    if (event.prevHash !== prevHash) {
      return { valid: false, brokenAt: index, reason: "prev_hash_mismatch" };
    }
    const { hash, ...rest } = event;
    if (hashOf(rest, hashFn) !== hash)
      return { valid: false, brokenAt: index, reason: "hash_mismatch" };
    prevHash = hash;
  }
  if (options.expectedHead !== undefined && options.expectedHead !== prevHash) {
    return { valid: false, brokenAt: events.length, reason: "head_mismatch" };
  }
  return { valid: true, count: events.length, head: prevHash };
}
