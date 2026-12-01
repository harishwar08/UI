import { integrationsUrl, publicOrigin } from "@/lib/integrations/urls";

export const META_STATE_COOKIE = "meta_oauth_state";

/** Must match a "Valid OAuth Redirect URI" in the Meta app settings exactly. */
export function metaRedirectUri(request: Request): string {
  return `${publicOrigin(request)}/api/integrations/meta/callback`;
}

/** Back to the lead ads card on Integrations, with how the connect went. */
export function leadAdsUrl(request: Request, params: Record<string, string>): URL {
  return integrationsUrl(request, "lead-ads", params);
}
