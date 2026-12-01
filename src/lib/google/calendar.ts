/**
 * Google Calendar for booked visits: the OAuth calls that connect a business's calendar, and
 * adding or moving an event on it. With fetch, like the Meta clients, so there is no SDK to keep up with.
 */

const TIMEOUT_MS = 10_000;
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";

/** Adds and changes events on calendars the owner owns: the narrowest scope that reaches their main calendar. */
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned";
// Their address too, so the card can say whose calendar visits go to.
const SCOPES = ["openid", "email", CALENDAR_SCOPE];

export const GOOGLE_STATE_COOKIE = "google_oauth_state";

export type GoogleConfig = { clientId: string; clientSecret: string };

export function getGoogleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function consentUrl(config: GoogleConfig, redirectUri: string, state: string): string {
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    // Visits are added long after the owner has left, which takes a refresh token: Google gives
    // one only for offline access, and on a reconnect only when it asks for consent again.
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  }).toString();
  return url.toString();
}

export class GoogleError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Google no longer accepts the refresh token: revoked, expired or the password changed. */
    readonly accessLost = false
  ) {
    super(message);
  }
}

type TokenResponse = { access_token: string; refresh_token?: string; id_token?: string; scope?: string };

async function token(config: GoogleConfig, params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...params }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new GoogleError(data.error_description ?? data.error ?? `Google sign-in error ${res.status}`, res.status, data.error === "invalid_grant");
  }
  return data as TokenResponse;
}

/**
 * The address in Google's ID token. It came straight from Google's token endpoint over TLS, so
 * Google's own guidance is that its signature needn't be checked.
 */
function emailOf(idToken: string | undefined): string | null {
  try {
    const payload = JSON.parse(Buffer.from(idToken?.split(".")[1] ?? "", "base64url").toString("utf8"));
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

/** Swaps the code from Google's redirect for lasting access to the owner's calendar. */
export async function exchangeCode(
  config: GoogleConfig,
  code: string,
  redirectUri: string
): Promise<{ refreshToken: string; email: string | null }> {
  const data = await token(config, { code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  // Google lets the owner untick the calendar on its consent screen.
  if (!(data.scope ?? "").split(" ").includes(CALENDAR_SCOPE)) {
    throw new GoogleError("Calendar access wasn't ticked. Connect again and allow it, so visits can be added.", 400);
  }
  if (!data.refresh_token) throw new GoogleError("Google didn't give lasting access. Please connect again.", 400);
  return { refreshToken: data.refresh_token, email: emailOf(data.id_token) };
}

export async function accessToken(config: GoogleConfig, refreshToken: string): Promise<string> {
  return (await token(config, { refresh_token: refreshToken, grant_type: "refresh_token" })).access_token;
}

/** Best effort, on disconnect: the owner may already have removed access in their Google account. */
export async function revokeToken(refreshToken: string): Promise<void> {
  await fetch(REVOKE_URL, {
    method: "POST",
    body: new URLSearchParams({ token: refreshToken }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => undefined);
}

export type CalendarEvent = {
  /** Base32hex (0-9, a-v), 5 to 1024 characters, unique in the calendar. */
  id: string;
  summary: string;
  description: string;
  start: Date;
  minutes: number;
  timeZone: string;
};

/**
 * Adds the event, or leaves it be when it's already there: its id is fixed by the caller, so
 * the same visit is never added twice.
 */
export async function addEvent(accessToken: string, calendarId: string, event: CalendarEvent): Promise<"added" | "already there"> {
  const end = new Date(event.start.getTime() + event.minutes * 60_000);
  const res = await fetch(`${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: event.id,
      summary: event.summary,
      description: event.description,
      start: { dateTime: event.start.toISOString(), timeZone: event.timeZone },
      end: { dateTime: end.toISOString(), timeZone: event.timeZone },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 409) return "already there";
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new GoogleError(data.error?.message ?? `Google Calendar error ${res.status}`, res.status);
  }
  return "added";
}

/**
 * Moves an event added before to the event's new time and words. One the owner deleted comes
 * back: it's a new booking, made on a later call.
 */
export async function moveEvent(accessToken: string, calendarId: string, event: CalendarEvent): Promise<void> {
  const end = new Date(event.start.getTime() + event.minutes * 60_000);
  const res = await fetch(`${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(event.id)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: event.summary,
      description: event.description,
      start: { dateTime: event.start.toISOString(), timeZone: event.timeZone },
      end: { dateTime: end.toISOString(), timeZone: event.timeZone },
      status: "confirmed",
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new GoogleError(data.error?.message ?? `Google Calendar error ${res.status}`, res.status);
  }
}
