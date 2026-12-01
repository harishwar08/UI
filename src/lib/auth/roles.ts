/** Where a signed-in account goes. One without a business is sent on to onboarding from there. */
export const HOME_PATH = "/dashboard";

/** Where an account sets up its business before it reaches the dashboard. */
export const ONBOARDING_PATH = "/onboarding";

/**
 * `next` if it is one of our pages a signed-in account may open, else null. Never an outside
 * address: "//host" and "/\host" are rejected, since browsers treat both as hosts.
 */
export function safeReturnPath(next: string | null): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return [HOME_PATH, ONBOARDING_PATH].some((prefix) => next === prefix || next.startsWith(`${prefix}/`)) ? next : null;
}
