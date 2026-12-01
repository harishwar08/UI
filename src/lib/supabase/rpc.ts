/**
 * Whether a database function call failed because the function doesn't exist yet: its migration
 * hasn't been pushed. PostgREST answers PGRST202; Postgres itself, 42883.
 */
export function isMissingFunction(error: { code?: string } | null): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/** The same for a column: Postgres answers 42703; PostgREST's schema cache, PGRST204. */
export function isMissingColumn(error: { code?: string } | null): boolean {
  return error?.code === "42703" || error?.code === "PGRST204";
}

/** The same for a table: PostgREST answers PGRST205; Postgres itself, 42P01. */
export function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === "PGRST205" || error?.code === "42P01";
}
