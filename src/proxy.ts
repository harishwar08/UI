import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * Keeps people signed in: refreshes the Supabase session cookies on each page load (server
 * components can't write cookies, so a refresh made there is lost and the session ends), and sends
 * signed-out visitors from the dashboard to /login. It must sit in src/, beside app/, or Next.js
 * never runs it.
 */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Not static files, and not /api: route handlers refresh their own cookies, and webhooks and
  // cron carry no session to refresh.
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|mp3)$).*)"],
};
