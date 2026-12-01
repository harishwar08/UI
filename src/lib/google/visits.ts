import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { formatPhone } from "@/lib/format";
import { accessToken, addEvent, getGoogleConfig, GoogleError, moveEvent } from "@/lib/google/calendar";
import { decryptSecret } from "@/lib/whatsapp/token-crypto";

type AdminClient = SupabaseClient<Database>;

// How long a booked visit blocks in the owner's calendar; the caller only gave a start time.
const VISIT_MINUTES = 30;

/**
 * The event's id in Google: the lead's own id, whose hex digits are all allowed there. A lead has
 * one visit, so a callback that confirms it again never adds a second event.
 */
const eventId = (leadId: string) => `visit${leadId.replace(/-/g, "")}`;

/**
 * Whether the business has connected a Google Calendar for its visits. Throws when that can't be
 * read, so the knowledge sync never takes the visit read-back off an agent over a failed read.
 */
export async function calendarConnected(supabase: AdminClient, businessId: string): Promise<boolean> {
  if (!getGoogleConfig()) return false;
  const { data, error } = await supabase.from("google_calendar_connections").select("business_id").eq("business_id", businessId).maybeSingle();
  // Before the phase 30 migration there's no table, and so nothing connected.
  if (error && error.code !== "42P01" && error.code !== "PGRST205") throw new Error(`Couldn't read the business's calendar connection: ${error.message}`);
  return Boolean(data);
}

/** Not added: `failed` when Google refused, rather than there being nothing to add. */
export type CalendarResult = { added: true; event: "added" | "moved" | "kept" } | { added: false; failed: boolean; reason: string };

/**
 * Puts a visit booked on a call into the business's Google Calendar, if it has connected one.
 * The event is the lead's, so a webhook delivered twice, or a later call that confirms the same
 * time, leaves it as it is (the owner may have moved it); a later call that agrees a new time
 * moves it there.
 */
export async function addVisitToCalendar(supabase: AdminClient, attemptId: string): Promise<CalendarResult> {
  const config = getGoogleConfig();
  if (!config) return { added: false, failed: false, reason: "Google Calendar isn't set up on this platform" };

  const { data: attempt } = await supabase
    .from("call_attempts")
    .select("id, lead_id, business_id, preferred_visit_at, summary, created_at")
    .eq("id", attemptId)
    .maybeSingle();
  if (!attempt?.preferred_visit_at) return { added: false, failed: false, reason: "no visit was booked" };

  // Fails before the phase 30 migration too, which means the same: nothing connected.
  const { data: connection } = await supabase
    .from("google_calendar_connections")
    .select("*")
    .eq("business_id", attempt.business_id)
    .maybeSingle();
  if (!connection) return { added: false, failed: false, reason: "the business hasn't connected Google Calendar" };

  const [{ data: lead }, { data: business }, { data: before }] = await Promise.all([
    supabase.from("leads").select("name, phone, enquiry").eq("id", attempt.lead_id).maybeSingle(),
    supabase.from("businesses").select("timezone").eq("id", attempt.business_id).maybeSingle(),
    // The time an earlier call on this lead booked, if one did.
    supabase
      .from("call_attempts")
      .select("preferred_visit_at")
      .eq("lead_id", attempt.lead_id)
      .neq("id", attempt.id)
      .not("preferred_visit_at", "is", null)
      .lt("created_at", attempt.created_at)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const phone = lead?.phone ? formatPhone(lead.phone) : null;
  const base = process.env.APP_PUBLIC_URL?.trim().replace(/\/$/, "");
  const description = [
    phone ? `Phone: ${phone}` : null,
    lead?.enquiry ? `Enquiry: ${lead.enquiry}` : null,
    attempt.summary ? `\n${attempt.summary}` : null,
    base ? `\n${base}/dashboard/appointments` : null,
  ]
    .filter(Boolean)
    .join("\n");
  const event = {
    id: eventId(attempt.lead_id),
    summary: `Visit: ${lead?.name || phone || "a caller"}`,
    description,
    start: new Date(attempt.preferred_visit_at),
    minutes: VISIT_MINUTES,
    timeZone: business?.timezone || "Asia/Kolkata",
  };
  const rebooked = before?.preferred_visit_at ? Date.parse(before.preferred_visit_at) !== event.start.getTime() : false;

  let done: "added" | "moved" | "kept";
  try {
    const token = await accessToken(config, decryptSecret(connection.refresh_token_encrypted));
    if ((await addEvent(token, connection.calendar_id, event)) === "added") done = "added";
    else if (rebooked) {
      await moveEvent(token, connection.calendar_id, event);
      done = "moved";
    } else done = "kept";
  } catch (err) {
    const message =
      err instanceof GoogleError && err.accessLost
        ? "Google stopped letting us add events. Connect Google Calendar again."
        : (err as Error).message.slice(0, 300);
    await supabase.from("google_calendar_connections").update({ last_error: message }).eq("id", connection.id);
    return { added: false, failed: true, reason: message };
  }
  await supabase
    .from("google_calendar_connections")
    .update({ last_event_at: new Date().toISOString(), last_error: null })
    .eq("id", connection.id);
  return { added: true, event: done };
}
