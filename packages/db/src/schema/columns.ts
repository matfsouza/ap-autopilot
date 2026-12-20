import { bigint, customType, numeric, timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid("id").primaryKey().defaultRandom();
export const centavos = (name: string) => bigint(name, { mode: "number" });
export const quantity = (name: string) =>
  numeric(name, { precision: 15, scale: 4, mode: "number" });
export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
export const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * jsonb that keeps bare strings as strings. With postgres.js, drizzle's own
 * jsonb hands the raw value to the driver, so "0123" would be stored as the
 * number 123. Serialising here makes the type explicit.
 */
export const json = <T>(name: string) =>
  customType<{ data: T; driverData: string }>({
    dataType: () => "jsonb",
    toDriver: (value) => JSON.stringify(value),
  })(name);
