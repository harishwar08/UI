/** Why /auth/callback or /auth/google sent the person back here, keyed by its ?error= code. */
const callbackErrors: Record<string, string> = {
  confirm_then_login: "We couldn't sign you in from that link. If you've confirmed your email, log in below. If not, sign up again for a fresh link.",
  signup_closed: "New accounts can't be made right now. If you already have one, log in with it.",
  google_cancelled: "Google sign-in was cancelled.",
  google_failed: "Google sign-in didn't finish. Try again.",
  link_expired: "That sign-in link has expired. Try again.",
  link_invalid: "That sign-in link is not valid. Try again.",
  not_configured: "Sign-in is not set up on this server.",
};

/** The message for the login page's ?error= code, or null when there is none. */
export function loginErrorMessage(code: string | string[] | undefined): string | null {
  if (typeof code !== "string") return null;
  return callbackErrors[code] ?? "Sign-in failed. Try again.";
}
