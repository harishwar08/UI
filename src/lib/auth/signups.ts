/**
 * Whether people can open their own account: the /signup form and "Continue with Google" (which
 * makes an account the first time). Closed while we hand out logins ourselves with
 * `npm run accounts:create`; the sign-up buttons on the site ask for setup instead. Open it again
 * together with [auth] enable_signup in supabase/config.toml, which is what really stops sign-ups.
 */
export const SIGNUPS_OPEN = true;

/** Where to ask for an account while sign-ups are closed: the setup offer on the landing page. */
export const ASK_FOR_ACCOUNT_HREF = "/#setup";
