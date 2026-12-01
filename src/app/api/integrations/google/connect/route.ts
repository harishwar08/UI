import { randomBytes } from "crypto";

import { NextResponse } from "next/server";

import { canManageBusiness, getAccessScope, primaryBusinessId } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { consentUrl, getGoogleConfig, GOOGLE_STATE_COOKIE } from "@/lib/google/calendar";
import { calendarUrl, googleRedirectUri } from "@/lib/google/oauth";
import { requestOrigin } from "@/lib/public-url";
import { createAdminClient } from "@/lib/supabase/admin";

/** Sends the owner to Google to let booked visits into their calendar. */
export async function GET(request: Request) {
  const config = getGoogleConfig();
  if (!config) return NextResponse.redirect(calendarUrl(request, { google: "not_configured" }));

  const session = await getSessionContext();
  if (!session) return NextResponse.redirect(new URL("/login", requestOrigin(request)));

  const supabase = createAdminClient();
  const businessId = supabase ? primaryBusinessId(await getAccessScope(supabase, session)) : null;
  if (!supabase || !businessId || !(await canManageBusiness(supabase, session, businessId))) {
    return NextResponse.redirect(calendarUrl(request, { google: "not_owner" }));
  }

  // The state ties Google's redirect back to this browser, so nobody can trick an owner into
  // sending their visits to someone else's calendar.
  const state = randomBytes(24).toString("hex");
  const response = NextResponse.redirect(consentUrl(config, googleRedirectUri(request), state));
  response.cookies.set(GOOGLE_STATE_COOKIE, state, {
    httpOnly: true,
    secure: new URL(request.url).protocol === "https:",
    sameSite: "lax",
    path: "/api/integrations/google",
    maxAge: 600,
  });
  return response;
}
