export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const cause = error instanceof Error && error.cause !== undefined ? error.cause : error;
  if (typeof cause !== "object" || cause === null) return false;
  const pg = cause as { code?: unknown; constraint_name?: unknown };
  if (pg.code !== "23505") return false;
  return constraint === undefined || pg.constraint_name === constraint;
}
