import { classifyPixKey, isValidCnpj, normalizeCnpj } from "@ap/domain";
import { z } from "zod";

const Centavos = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const CnpjSchema = z
  .string()
  .trim()
  .refine(isValidCnpj, "CNPJ check digits do not match")
  .transform(normalizeCnpj);

/** Decimal string with up to 4 places, the precision NF-e uses; never a float. */
export const QuantitySchema = z
  .string()
  .regex(/^\d{1,11}(\.\d{1,4})?$/, 'Use a dot-decimal string with up to 4 places, e.g. "12.5"');

const PixKeySchema = z
  .string()
  .trim()
  .max(77)
  .transform((value, ctx) => {
    const key = classifyPixKey(value);
    if (key.type === "invalid") {
      ctx.addIssue({
        code: "custom",
        message: "Not a valid Pix key (CPF, CNPJ, e-mail, +55 phone or EVP)",
      });
      return z.NEVER;
    }
    return key.value;
  });

const bankFields = {
  pixKey: PixKeySchema.nullable().default(null),
  bankCode: z
    .string()
    .regex(/^\d{3}$/, "Three-digit COMPE code")
    .nullable()
    .default(null),
  bankAgency: z
    .string()
    .regex(/^\d{1,5}(-[\dXx])?$/)
    .nullable()
    .default(null),
  bankAccount: z
    .string()
    .regex(/^\d{1,13}-[\dXx]$/, "Account with check digit, e.g. 12345-6")
    .nullable()
    .default(null),
};

interface BankAccountFields {
  bankCode: string | null;
  bankAgency: string | null;
  bankAccount: string | null;
}
const allOrNone = (b: BankAccountFields) => {
  const filled = [b.bankCode, b.bankAgency, b.bankAccount].filter((v) => v !== null).length;
  return filled === 0 || filled === 3;
};
const TOGETHER = { message: "Bank code, agency and account go together" };

export const BankDetailsSchema = z.object(bankFields).refine(allOrNone, TOGETHER);

export const CreateSupplierSchema = z
  .object({
    cnpj: CnpjSchema,
    name: z.string().trim().min(2).max(200),
    email: z.email().max(254).nullable().default(null),
    ...bankFields,
  })
  .refine(allOrNone, TOGETHER);

export const SupplierSchema = z
  .object({
    id: z.uuid(),
    cnpj: z.string(),
    name: z.string(),
    email: z.string().nullable(),
    pixKey: z.string().nullable(),
    bankCode: z.string().nullable(),
    bankAgency: z.string().nullable(),
    bankAccount: z.string().nullable(),
    bankDetailsChangedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "Supplier" });

export const ListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const SupplierListSchema = z
  .object({ items: z.array(SupplierSchema), nextCursor: z.string().nullable() })
  .meta({ id: "SupplierList" });

export const CreatePurchaseOrderSchema = z.object({
  supplierId: z.uuid(),
  number: z.string().trim().min(1).max(60),
  items: z
    .array(
      z.object({
        code: z.string().trim().max(60).default(""),
        description: z.string().trim().min(1).max(500),
        quantity: QuantitySchema,
        unitPriceCentavos: Centavos,
      }),
    )
    .min(1)
    .max(990),
});

const PurchaseOrderLineSchema = z.object({
  line: z.number().int().positive(),
  code: z.string(),
  description: z.string(),
  quantity: z.string(),
  receivedQuantity: z.string(),
  unitPriceCentavos: Centavos,
  totalCentavos: Centavos,
});

export const PurchaseOrderSchema = z
  .object({
    id: z.uuid(),
    number: z.string(),
    supplier: z.object({ id: z.uuid(), name: z.string(), cnpj: z.string() }),
    totalCentavos: Centavos,
    status: z.enum(["open", "partially_received", "received"]),
    items: z.array(PurchaseOrderLineSchema),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "PurchaseOrder" });

export const PurchaseOrderListQuerySchema = ListQuerySchema.extend({
  supplierId: z.uuid().optional(),
});

export const PurchaseOrderListSchema = z
  .object({ items: z.array(PurchaseOrderSchema), nextCursor: z.string().nullable() })
  .meta({ id: "PurchaseOrderList" });

export const CreateReceiptSchema = z.object({
  receivedAt: z.iso.datetime().optional(),
  items: z
    .array(z.object({ line: z.number().int().positive(), quantity: QuantitySchema }))
    .min(1)
    .refine((items) => new Set(items.map((i) => i.line)).size === items.length, "Each line once"),
});

export const ReceiptSchema = z
  .object({
    id: z.uuid(),
    purchaseOrderId: z.uuid(),
    receivedAt: z.iso.datetime(),
    items: z.array(z.object({ line: z.number().int(), quantity: z.string() })),
  })
  .meta({ id: "GoodsReceipt" });

export type CreateSupplier = z.infer<typeof CreateSupplierSchema>;
export type BankDetails = z.infer<typeof BankDetailsSchema>;
export type Supplier = z.infer<typeof SupplierSchema>;
export type CreatePurchaseOrder = z.infer<typeof CreatePurchaseOrderSchema>;
export type PurchaseOrder = z.infer<typeof PurchaseOrderSchema>;
export type CreateReceipt = z.infer<typeof CreateReceiptSchema>;
