/**
 * Cloudflare Turnstile on the server: checks the token a public form sends, so bots can't post
 * the setup request or start demo calls. Sign-up, login and password reset are checked by
 * Supabase itself ([auth.captcha] in supabase/config.toml), with the same secret.
 *
 * Off when TURNSTILE_SECRET_KEY isn't set (local dev without keys): every request passes. Set it
 * together with NEXT_PUBLIC_TURNSTILE_SITE_KEY, or the forms send no token and are refused.
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function turnstileEnabled(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
}

/** True when the token is a fresh pass from Cloudflare (or the check is off). */
export async function verifyTurnstile(token: unknown, ip: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;

  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set("remoteip", ip);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
    const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!data.success) console.warn("[turnstile] refused:", data["error-codes"]?.join(", ") ?? "no reason");
    return data.success === true;
  } catch (err) {
    // Cloudflare unreachable: refuse, since the form can simply be sent again.
    console.error("[turnstile] verify failed:", (err as Error).message);
    return false;
  }
}

export const TURNSTILE_REFUSED = "We couldn't check that you're a person. Please wait a moment and try again.";
