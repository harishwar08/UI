/**
 * The platform's admins: the emails in ADMIN_EMAILS (comma-separated), kept in the server's
 * settings rather than the database, so making someone an admin needs no migration and no row.
 * Kept apart from admin.ts so session.ts can use it without an import cycle.
 */
function adminEmails(): Set<string> {
  return new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isPlatformAdmin(email: string | null | undefined): boolean {
  return !!email && adminEmails().has(email.trim().toLowerCase());
}
