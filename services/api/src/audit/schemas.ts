import { z } from "zod";

export const AuditEventSchema = z
  .object({
    seq: z.number().int().nonnegative(),
    at: z.iso.datetime(),
    actor: z.string(),
    type: z.string(),
    summary: z.string(),
    hash: z.string(),
    prevHash: z.string(),
  })
  .meta({ id: "AuditEvent" });

export const AuditEventsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(60),
});

export const AuditVerifyQuerySchema = z.object({
  expectedHead: z
    .string()
    .regex(/^[0-9a-f]{64}$/, "Expected a lowercase sha256 hex digest")
    .optional(),
});

export const AuditVerificationSchema = z
  .object({
    valid: z.boolean(),
    checkedEvents: z.number().int().nonnegative(),
    head: z.string().optional(),
    brokenAt: z.number().int().nonnegative().optional(),
    reason: z
      .enum(["sequence_gap", "prev_hash_mismatch", "hash_mismatch", "head_mismatch"])
      .optional(),
  })
  .meta({ id: "AuditVerification" });

export type AuditEventView = z.infer<typeof AuditEventSchema>;
export type AuditVerification = z.infer<typeof AuditVerificationSchema>;
