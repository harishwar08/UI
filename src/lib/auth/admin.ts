import { notFound } from "next/navigation";

import { isPlatformAdmin } from "@/lib/auth/admin-emails";
import { getSessionContext, type SessionContext } from "@/lib/auth/session";

export { isPlatformAdmin };

/**
 * The admin portal's gate (admin-emails.ts says who). Owners never see the portal; to everyone
 * else it doesn't exist (404).
 */

/** The signed-in admin, or null for anyone else (signed out included). */
export async function getAdminSession(): Promise<SessionContext | null> {
  const session = await getSessionContext();
  return session && isPlatformAdmin(session.email) ? session : null;
}

/** For admin pages: anyone who isn't an admin gets a plain 404. */
export async function requireAdmin(): Promise<SessionContext> {
  const session = await getAdminSession();
  if (!session) notFound();
  return session;
}
