import { createHash } from "crypto";

import { createAdminClient } from "@/lib/supabase/admin";

const PHONE_COOLDOWN_MINUTES = 10;
const IP_WINDOW_MINUTES = 60;
const IP_MAX_SUBMISSIONS = 5;
// Posts for one number this close together are one submission (a double click, or a burst of
// them at once); the ten-minute cooldown above still applies after it.
const PHONE_BURST_SECONDS = 60;
// Allowance for the app server's clock running behind the database's.
const FUTURE_SLACK_MINUTES = 5;

export type ThrottleVerdict = { allowed: true } | { allowed: false; reason: string };

export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  // Salted with the service role key so the hashes are useless if the table leaks.
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

/** A number's throttle key, salted like the visitor's, so intake_throttle never holds a number. */
function phoneKey(phone: string): string {
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return `phone:${createHash("sha256").update(`${salt}:phone:${phone}`).digest("hex")}`;
}

/**
 * The visitor's address, as our proxy saw it. Caddy (deploy/Caddyfile) sits in front of the app
 * and, with no trusted_proxies set, doesn't pass on an X-Forwarded-For the visitor sent: it writes
 * the address it was connected from. Where a proxy appends instead, that address is still the
 * right-most entry, and everything to its left is whatever the visitor chose to send, so the
 * right-most entry is the one taken. X-Real-IP is read only with no X-Forwarded-For at all
 * (a local run with no proxy): Caddy doesn't set it, so behind Caddy anyone could.
 */
export function clientIpFrom(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const entries = forwarded.split(",").map((entry) => entry.trim()).filter(Boolean);
    return entries.at(-1) ?? null;
  }
  return request.headers.get("x-real-ip");
}

/**
 * Each accepted submission places a real phone call, so an unthrottled form
 * lets anyone spend the account's call budget on arbitrary numbers.
 */
export async function checkSubmissionAllowed(
  phone: string,
  ipHash: string | null
): Promise<ThrottleVerdict> {
  const supabase = createAdminClient();
  if (!supabase) return { allowed: true };

  // The cooldown guards the call budget, so a request whose call was never placed (still
  // "new", e.g. the voice account refused it) does not block a retry. Anything from the last
  // minute still counts, so a double submit cannot slip in while the first call is dialling.
  const phoneSince = new Date(Date.now() - PHONE_COOLDOWN_MINUTES * 60_000).toISOString();
  const justNow = new Date(Date.now() - 60_000).toISOString();
  // Real rows are stamped now() by the database; a row dated later than a little clock slack
  // was written to block a number or visitor on every business's form, so it does not count.
  const notAfter = new Date(Date.now() + FUTURE_SLACK_MINUTES * 60_000).toISOString();
  const { data: recentForPhone } = await supabase
    .from("leads")
    .select("id")
    .eq("phone", phone)
    .gte("created_at", phoneSince)
    .lte("created_at", notAfter)
    // A first call held for calling hours (create-lead.ts) is still "new", but its call is coming.
    .or(`status.neq.new,created_at.gte.${justNow},callback_status.eq.scheduled`)
    .limit(1);

  if (recentForPhone?.length) return phoneRefusal();

  // Taken in one statement each (phase 59), so posts arriving together can't all pass the checks
  // above before any of them is saved.
  const { data: refused, error: slotError } = await supabase.rpc("take_intake_slot", {
    p_phone_key: phoneKey(phone),
    p_ip_key: ipHash ? `ip:${ipHash}` : null,
    p_phone_secs: PHONE_BURST_SECONDS,
    p_ip_secs: IP_WINDOW_MINUTES * 60,
    p_ip_max: IP_MAX_SUBMISSIONS,
  });
  if (!slotError) {
    if (refused === "phone") return phoneRefusal();
    if (refused === "ip") return ipRefusal();
    return { allowed: true };
  }
  // Before phase 59 is pushed (or if it can't be reached): the counts below, as before.
  console.warn(`[Lead intake] throttle not taken atomically: ${slotError.message}`);

  if (ipHash) {
    const ipSince = new Date(Date.now() - IP_WINDOW_MINUTES * 60_000).toISOString();
    const { count } = await supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", ipSince)
      .lte("created_at", notAfter);

    if ((count ?? 0) >= IP_MAX_SUBMISSIONS) return ipRefusal();
  }

  return { allowed: true };
}

function phoneRefusal(): ThrottleVerdict {
  return {
    allowed: false,
    reason: `We already have a request for this number. Please wait ${PHONE_COOLDOWN_MINUTES} minutes before submitting again.`,
  };
}

function ipRefusal(): ThrottleVerdict {
  return { allowed: false, reason: "Too many requests from this location. Please try again later." };
}
