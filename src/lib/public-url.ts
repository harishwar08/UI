import { headers } from "next/headers";

/**
 * The platform's public address, for links that leave the dashboard: ad links, webhook URLs.
 * APP_PUBLIC_URL when set, not whatever host the owner happens to be browsing from.
 */
export async function publicBaseUrl(): Promise<string> {
  const configured = process.env.APP_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * The site this request came to, for redirects that must land back on it: sign-in cookies belong
 * to that host. Not request.url's origin: on our server Next builds it from the address it listens
 * on, https://0.0.0.0:3000, so the host comes from Caddy's headers (Vercel sends the same ones).
 */
export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const first = (name: string) => request.headers.get(name)?.split(",")[0]?.trim() || null;
  const host = first("x-forwarded-host") ?? first("host");
  if (!host) return url.origin;
  return `${first("x-forwarded-proto") ?? url.protocol.slice(0, -1)}://${host}`;
}
