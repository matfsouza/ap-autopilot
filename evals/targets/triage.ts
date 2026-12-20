import {
  centavos,
  decide,
  localDate,
  runInvoiceChecks,
  type CheckResult,
  type Decision,
  type InvoiceCheckContext,
} from "@ap/domain";
import { z } from "zod";

const Account = z.strictObject({ bank: z.string(), agency: z.string(), account: z.string() });
const Amount = z.number().int().nonnegative();

export const TriageInput = z.strictObject({
  now: z.iso.datetime({ offset: true }),
  invoice: z.strictObject({
    issuer_cnpj: z.string(),
    amount_centavos: Amount,
    due_date: z.iso.date().optional(),
  }),
  supplier: z.strictObject({
    cnpj: z.string(),
    is_new: z.boolean(),
    last_paid_account: Account.optional(),
  }),
  is_duplicate: z.boolean(),
  boleto: z
    .strictObject({ linha_digitavel: z.string(), beneficiary_cnpj: z.string().optional() })
    .optional(),
  pix: z.strictObject({ key: z.string(), dict_owner_document: z.string().optional() }).optional(),
  payee_account: Account.optional(),
  extraction: z
    .strictObject({
      fields: z.array(z.strictObject({ name: z.string(), confidence: z.number() })),
      default_threshold: z.number(),
      thresholds: z.record(z.string(), z.number()).default({}),
    })
    .optional(),
  policy: z.strictObject({ auto_approve_limit_centavos: Amount }),
});
export type TriageInput = z.infer<typeof TriageInput>;

export interface ToolCall {
  readonly name: "block_invoice" | "request_review" | "request_approval" | "schedule_payment";
  readonly args: Readonly<Record<string, unknown>>;
}

export interface TriageResult {
  readonly output: { readonly decision: Decision; readonly message: string };
  readonly toolCalls: readonly ToolCall[];
}

export function toCheckContext(input: TriageInput): InvoiceCheckContext {
  const { invoice, supplier, boleto, pix, extraction } = input;
  return {
    now: new Date(input.now),
    invoice: {
      issuerCnpj: invoice.issuer_cnpj,
      amount: centavos(invoice.amount_centavos),
      ...(invoice.due_date !== undefined && { dueDate: localDate(invoice.due_date) }),
    },
    supplier: {
      cnpj: supplier.cnpj,
      isNew: supplier.is_new,
      ...(supplier.last_paid_account && { lastPaidAccount: supplier.last_paid_account }),
    },
    isDuplicate: input.is_duplicate,
    ...(boleto && {
      boleto: {
        linhaDigitavel: boleto.linha_digitavel,
        ...(boleto.beneficiary_cnpj !== undefined && { beneficiaryCnpj: boleto.beneficiary_cnpj }),
      },
    }),
    ...(pix && {
      pix: {
        key: pix.key,
        ...(pix.dict_owner_document !== undefined && {
          dictOwnerDocument: pix.dict_owner_document,
        }),
      },
    }),
    ...(input.payee_account && { payeeAccount: input.payee_account }),
    ...(extraction && {
      extraction: {
        fields: extraction.fields,
        thresholds: extraction.thresholds,
        defaultThreshold: extraction.default_threshold,
      },
    }),
  };
}

function toolCallFor(
  decision: Decision,
  failures: readonly CheckResult[],
  input: TriageInput,
): ToolCall {
  const codes = failures.map((check) => check.code);
  const amount = input.invoice.amount_centavos;
  switch (decision) {
    case "block": {
      const blocking = failures.find((check) => check.severity === "block");
      return { name: "block_invoice", args: { reason: blocking?.code, checks: codes } };
    }
    case "needs_review":
      return { name: "request_review", args: { reasons: codes } };
    case "pending_approval":
      return {
        name: "request_approval",
        args: {
          amount_centavos: amount,
          reasons: codes.length > 0 ? codes : ["above_auto_approve_limit"],
        },
      };
    case "auto_approve":
      return {
        name: "schedule_payment",
        args: { amount_centavos: amount, due_date: input.invoice.due_date ?? null },
      };
  }
}

/**
 * The decision engine dressed as an agent: it answers with the tool it would
 * call. Suites written against this contract keep working if the rules are
 * ever wrapped in an LLM that picks the tools itself.
 */
export function triage(input: TriageInput): TriageResult {
  const checks = runInvoiceChecks(toCheckContext(input));
  const decision = decide(checks, centavos(input.invoice.amount_centavos), {
    autoApproveLimit: centavos(input.policy.auto_approve_limit_centavos),
  });
  const failures = checks.filter((check) => !check.passed);
  const message =
    failures.length > 0
      ? `${decision}: ${failures.map((check) => check.reason).join("; ")}`
      : `${decision}: every check passed`;
  return { output: { decision, message }, toolCalls: [toolCallFor(decision, failures, input)] };
}

/** agent-eval-ci module target. */
export default function triageAgent(input: unknown): TriageResult {
  return triage(TriageInput.parse(input));
}
