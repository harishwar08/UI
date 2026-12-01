import { NextResponse } from "next/server";

import { HOME_PATH, ONBOARDING_PATH, safeReturnPath } from "@/lib/auth/roles";
import { requestOrigin } from "@/lib/public-url";
import { createClient } from "@/lib/supabase/server";

const RESET_PASSWORD = "/reset-password";

/**
 * Where Supabase sends people back to after Google sign-in, the sign-up confirmation email and
 * password reset links. A new account goes on to the dashboard like any other, which sends it to
 * onboarding until it has set up its business.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = requestOrigin(request);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const toLogin = (error: string) => NextResponse.redirect(`${origin}/login?error=${error}`);

  // Google sends ?error=access_denied when the person cancels on its consent screen, and Supabase
  // sends ?error= for a confirmation or reset link that has expired or was used already, or for a
  // new Google account while sign-ups are switched off.
  if (searchParams.get("error")) {
    if (next === RESET_PASSWORD) return NextResponse.redirect(`${origin}/forgot-password?error=link_expired`);
    if (searchParams.get("error_code") === "signup_disabled") return toLogin("signup_closed");
    return toLogin(next === ONBOARDING_PATH ? "confirm_then_login" : "google_cancelled");
  }
  if (!code) return toLogin("link_invalid");

  const supabase = await createClient();
  if (!supabase) return toLogin("not_configured");

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    if (next === RESET_PASSWORD) return NextResponse.redirect(`${origin}/forgot-password?error=link_expired`);
    // A confirmation link opened in another browser can't sign in there, though it has
    // confirmed the email, so logging in finishes the job.
    return toLogin(next === ONBOARDING_PATH ? "confirm_then_login" : "link_expired");
  }
  if (next === RESET_PASSWORD) return NextResponse.redirect(`${origin}${RESET_PASSWORD}`);

  return NextResponse.redirect(`${origin}${safeReturnPath(next) ?? HOME_PATH}`);
}
