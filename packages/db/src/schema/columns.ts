import { bigint, numeric, timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid("id").primaryKey().defaultRandom();
export const centavos = (name: string) => bigint(name, { mode: "number" });
export const quantity = (name: string) =>
  numeric(name, { precision: 15, scale: 4, mode: "number" });
export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
export const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
