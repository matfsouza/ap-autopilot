import { appendAudit, isUniqueViolation, suppliers, withTenant, type Database } from "@ap/db";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { decodeCursor, encodeCursor, escapeLike } from "../pagination.js";
import { conflict, notFound } from "../problem.js";
import type { BankDetails, CreateSupplier, Supplier } from "./schemas.js";

type Row = typeof suppliers.$inferSelect;

const columns = { row: suppliers, createdAtText: sql<string>`${suppliers.createdAt}::text` };

function toSupplier(row: Row): Supplier {
  return {
    id: row.id,
    cnpj: row.cnpj,
    name: row.name,
    email: row.email,
    pixKey: row.pixKey,
    bankCode: row.bankCode,
    bankAgency: row.bankAgency,
    bankAccount: row.bankAccount,
    bankDetailsChangedAt: row.bankDetailsChangedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

const lastDigits = (value: string | null) => (value === null ? null : `…${value.slice(-4)}`);

export class SupplierService {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date,
  ) {}

  async list(
    tenantId: string,
    query: { q?: string | undefined; cursor?: string | undefined; limit: number },
  ) {
    return withTenant(this.db, tenantId, async (tx) => {
      const where: SQL[] = [];
      if (query.q) {
        const digits = query.q.replace(/\D/g, "");
        const any = or(
          ilike(suppliers.name, `%${escapeLike(query.q)}%`),
          ...(digits.length >= 4 ? [ilike(suppliers.cnpj, `%${digits}%`)] : []),
        );
        if (any) where.push(any);
      }
      if (query.cursor) {
        const c = decodeCursor(query.cursor);
        where.push(
          sql`(${suppliers.createdAt}, ${suppliers.id}) < (${c.at}::timestamptz, ${c.id}::uuid)`,
        );
      }
      const rows = await tx
        .select(columns)
        .from(suppliers)
        .where(and(...where))
        .orderBy(desc(suppliers.createdAt), desc(suppliers.id))
        .limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: page.map((r) => toSupplier(r.row)),
        nextCursor:
          rows.length > query.limit && last ? encodeCursor(last.createdAtText, last.row.id) : null,
      };
    });
  }

  async create(tenantId: string, userId: string, input: CreateSupplier): Promise<Supplier> {
    const at = this.now();
    const hasBank = input.pixKey !== null || input.bankAccount !== null;
    try {
      return await withTenant(this.db, tenantId, async (tx) => {
        const [row] = await tx
          .insert(suppliers)
          .values({
            tenantId,
            ...input,
            ...(hasBank ? { bankDetailsChangedAt: at, bankDetailsChangedBy: userId } : {}),
          })
          .returning();
        if (!row) throw new Error("supplier insert returned nothing");
        await appendAudit(tx, {
          tenantId,
          type: "supplier.created",
          actor: userId,
          occurredAt: at,
          payload: { summary: `Fornecedor cadastrado: ${row.name}`, supplierId: row.id },
        });
        return toSupplier(row);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("A supplier with this CNPJ already exists");
      throw error;
    }
  }

  /**
   * Changing where a supplier is paid is the classic fraud move, so it is
   * stamped with who did it; that person can no longer approve the
   * supplier's invoices.
   */
  async changeBankDetails(tenantId: string, userId: string, id: string, input: BankDetails) {
    const at = this.now();
    return withTenant(this.db, tenantId, async (tx) => {
      const [row] = await tx
        .update(suppliers)
        .set({ ...input, bankDetailsChangedAt: at, bankDetailsChangedBy: userId })
        .where(eq(suppliers.id, id))
        .returning();
      if (!row) throw notFound("Supplier");
      await appendAudit(tx, {
        tenantId,
        type: "supplier.bank_details_changed",
        actor: userId,
        occurredAt: at,
        payload: {
          summary: `Dados bancários alterados: ${row.name}`,
          supplierId: row.id,
          pixKey: lastDigits(input.pixKey),
          bankAccount: lastDigits(input.bankAccount),
        },
      });
      return toSupplier(row);
    });
  }
}
