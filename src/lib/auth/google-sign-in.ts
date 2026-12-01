/**
 * Google sign-in straight from this site, without Supabase's redirect: the button sends the person to
 * Google's account chooser, Google sends them back to /auth/google with an ID token, and Supabase turns
 * the token into a session. Google's chooser then says "to continue to repeatfree.in", not the project's
 * supabase.co address. Google gets the nonce's hash and Supabase the nonce itself, so a captured token
 * can't be replayed, and the state ties Google's answer to the tab that asked for it. Browser only.
 */

/**
 * The web OAuth client's ID, the same client Supabase's Google provider uses. The client needs
 * <address>/auth/google as an Authorized redirect URI for each of this site's addresses, and
 * http://localhost:3000/auth/google. Unset: the button goes through Supabase instead.
 */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || null;

export const GOOGLE_RETURN_PATH = "/auth/google";

const STORAGE_KEY = "google-sign-in";

/** What openGoogle keeps for /auth/google, for this tab only. */
type Pending = { state: string; nonce: string; next: string | null };

/** Google's answer on /auth/google, or the login page's ?error= code for why there is none. */
export type GoogleAnswer = { idToken: string; nonce: string; next: string | null } | { error: "google_cancelled" | "google_failed" };

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Sends the browser to Google's account chooser, coming back to ?next= afterwards. Returns a message if it can't. */
export async function openGoogle(clientId: string, next: string | null): Promise<string | null> {
  const pending: Pending = { state: crypto.randomUUID(), nonce: crypto.randomUUID(), next };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    return "This browser is blocking the site storage Google sign-in needs. Allow it, or log in with email.";
  }
  const hashed = toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pending.nonce)));
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: new URL(GOOGLE_RETURN_PATH, window.location.origin).toString(),
    response_type: "id_token",
    scope: "openid email profile",
    nonce: hashed,
    state: pending.state,
    prompt: "select_account",
  }).toString();
  window.location.assign(url);
  return null;
}

/** Reads Google's answer on /auth/google and checks it against what openGoogle kept. Once only: it clears both. */
export function readGoogleAnswer(): GoogleAnswer {
  // Google answers in the #fragment, or the query for a few errors.
  const answer = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
  // The token is a credential: out of the address bar and the history.
  window.history.replaceState(null, "", window.location.pathname);
  let pending: Pending | null = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as Pending | null;
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {}

  const error = answer.get("error");
  if (error) return { error: error === "access_denied" ? "google_cancelled" : "google_failed" };
  const idToken = answer.get("id_token");
  if (!idToken || !pending || answer.get("state") !== pending.state) return { error: "google_failed" };
  return { idToken, nonce: pending.nonce, next: pending.next };
}
