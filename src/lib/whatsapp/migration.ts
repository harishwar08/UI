// Postgres and PostgREST codes for a missing table or column.
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);

/** Whether a query failed only because the phase 27 migration hasn't run yet. */
export function beforeWhatsAppMigration(error: { code?: string } | null | undefined): boolean {
  return Boolean(error && MISSING.has(error.code ?? ""));
}
