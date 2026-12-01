import { integrationsUrl, publicOrigin } from "@/lib/integrations/urls";

/** Must be listed exactly under the OAuth client's "Authorized redirect URIs" in Google Cloud. */
export function googleRedirectUri(request: Request): string {
  return `${publicOrigin(request)}/api/integrations/google/callback`;
}

/** Back to the Google Calendar card on Integrations, with how the connect went. */
export function calendarUrl(request: Request, params: Record<string, string>): URL {
  return integrationsUrl(request, "google-calendar", params);
}
