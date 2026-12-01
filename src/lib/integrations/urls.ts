/** Where the Integrations connect flows send the owner, and the address they redirect through. */

import { requestOrigin } from "@/lib/public-url";

/** APP_PUBLIC_URL when set, so redirect URIs match what the provider has on file; else this request's origin. */
export function publicOrigin(request: Request): string {
  const configured = process.env.APP_PUBLIC_URL?.trim();
  return configured ? configured.replace(/\/$/, "") : requestOrigin(request);
}

/** The Integrations page with a connect flow's result in the query, scrolled to that integration. */
export function integrationsUrl(request: Request, section: string, params: Record<string, string>): URL {
  const url = new URL("/dashboard/integrations", publicOrigin(request));
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.hash = section;
  return url;
}
