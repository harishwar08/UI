import { timingSafeEqual } from "crypto";

/**
 * Whether a request comes from the scheduler. Vercel Cron sends "Authorization: Bearer
 * $CRON_SECRET" automatically when the env var is set. While the secret is being changed,
 * CRON_SECRET_PREVIOUS keeps the old one valid until pg_cron's Vault copy matches.
 */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return process.env.NODE_ENV === "development";

  const received = Buffer.from(request.headers.get("authorization") ?? "");
  return [secret, process.env.CRON_SECRET_PREVIOUS?.trim()].some((value) => {
    if (!value) return false;
    const expected = Buffer.from(`Bearer ${value}`);
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}
