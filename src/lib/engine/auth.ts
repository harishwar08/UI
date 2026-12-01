import { timingSafeEqual } from "crypto";

/**
 * Whether a request comes from our voice engine (voice-agent/), which sends
 * "Authorization: Bearer $ENGINE_SECRET". Unlike the scheduler there is no development
 * bypass: the engine reads the same .env.local, so local runs have the secret too.
 */
export function engineAuthorized(request: Request): boolean {
  const secret = process.env.ENGINE_SECRET?.trim();
  if (!secret) return false;
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return received.length === expected.length && timingSafeEqual(received, expected);
}
