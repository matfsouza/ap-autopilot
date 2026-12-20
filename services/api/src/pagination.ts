import { z } from "zod";
import { badRequest } from "./problem.js";

const CursorSchema = z.tuple([z.string().max(40), z.uuid()]);

/** Opaque keyset cursor. The timestamp stays as Postgres text so microseconds survive. */
export function encodeCursor(at: string, id: string): string {
  return Buffer.from(JSON.stringify([at, id])).toString("base64url");
}

export function decodeCursor(cursor: string): { at: string; id: string } {
  try {
    const [at, id] = CursorSchema.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
    if (Number.isNaN(Date.parse(at))) throw new Error("bad timestamp");
    return { at, id };
  } catch {
    throw badRequest("cursor is not valid; start again without it");
  }
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
