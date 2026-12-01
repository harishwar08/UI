import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { CALLING_HOURS, withinCallingHours } from "@/lib/leads/calling-hours";
import { placeCallForLead } from "@/lib/leads/create-lead";
import { recordCallFailure } from "@/lib/voice/call-failures";

type AdminClient = SupabaseClient<Database>;

// Calls placed per scheduler run; the rest wait for the next minute.
const BATCH = 10;
// Due callbacks read per run. Those waiting out a business's night stay at the front of the
// queue, so read past them to the businesses whose day it is.
const LOOK_AHEAD = 100;
// A callback this late (the scheduler was down, say) is no longer what the customer asked for.
const STALE_MS = 24 * 60 * 60 * 1000;
// Later than this, the agent apologises for the wait.
const LATE_MS = 30 * 60 * 1000;
// A callback claimed this long ago and still "calling" lost the run that claimed it (a restart
// mid-call-placing). Placing a call takes seconds, so this is long past any live run.
const STUCK_MS = 15 * 60 * 1000;

type DueLead = {
  id: string;
  business_id: string;
  ai_employee_id: string | null;
  name: string;
  phone: string;
  enquiry: string | null;
  callback_at: string;
  // Phase 52: a first call waiting for a free line, not a callback the customer asked for.
  waiting_for_line?: boolean;
  // Still "new": never called, so this is the first call, held for calling hours (create-lead.ts).
  status?: string;
  businesses: { timezone: string | null } | null;
};

const ASKED_FORMAT = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" } as const;

/** When the customer asked to be called, in the business's time zone. */
function askedAt(callbackAt: string, timeZone: string | null | undefined): string {
  const at = new Date(callbackAt);
  try {
    return at.toLocaleString("en-IN", { ...ASKED_FORMAT, timeZone: timeZone || "Asia/Kolkata" });
  } catch {
    // An unknown zone name throws; one bad business row must not stop every business's callbacks.
    return at.toLocaleString("en-IN", { ...ASKED_FORMAT, timeZone: "Asia/Kolkata" });
  }
}

/** What the agent is told on a first call held overnight: the customer sent the form outside calling hours. */
function heldFirstCallContext(sentAt: string, timeZone: string | null | undefined): string {
  return `The customer sent their enquiry at ${askedAt(sentAt, timeZone)}, outside calling hours (calls are only made from ${CALLING_HOURS.text}), so this is the first call to them: apologise briefly for not calling sooner, then go on as on any first call.`;
}

/** What the agent is told about the callback; one that comes late owns up to the wait. */
function callbackContext(callbackAt: string, timeZone: string | null | undefined, now: Date): string {
  const asked = `This is the callback the customer asked for at ${askedAt(callbackAt, timeZone)}.`;
  const rest = "then continue from where the last call left off.";
  if (now.getTime() - Date.parse(callbackAt) <= LATE_MS) return `${asked} Say you are calling back as promised, ${rest}`;
  const why = withinCallingHours(timeZone, new Date(callbackAt)) ? "" : ` (calls are only made from ${CALLING_HOURS.text})`;
  return `${asked} It comes later than they asked${why}: apologise briefly for the wait, ${rest}`;
}

/**
 * Calls every lead whose requested callback time has come, from the scheduler
 * (/api/campaigns/tick). Outside calling hours a callback stays scheduled, unclaimed,
 * until the business's morning. Each lead is claimed first, so two runs at once never
 * call the same person twice. A callback the customer asks for on that call is
 * scheduled again by the call's result, as on any other call. A first call that found all the
 * business's own lines busy waits here too (create-lead.ts), tried each run until a line frees.
 */
export async function runDueCallbacks(supabase: AdminClient, now = new Date(), place = placeCallForLead) {
  const { data, error } = await supabase
    .from("leads")
    // Every column, so a database without phase 52's waiting_for_line still reads its callbacks.
    .select("*, businesses(timezone)")
    .eq("callback_status", "scheduled")
    .lte("callback_at", now.toISOString())
    .order("callback_at", { ascending: true })
    .limit(LOOK_AHEAD);
  // Before the phase 21 migration there is nothing to call back.
  if (error) return [];

  const due = ((data ?? []) as unknown as DueLead[]).filter((lead) => withinCallingHours(lead.businesses?.timezone, now)).slice(0, BATCH);

  const results: { leadId: string; ok: boolean; error?: string }[] = [];
  for (const lead of due) {
    const { data: claimed } = await supabase
      .from("leads")
      .update({ callback_status: "calling" })
      .eq("id", lead.id)
      .eq("callback_status", "scheduled")
      .select("id");
    if (!claimed?.length) continue;

    if (now.getTime() - Date.parse(lead.callback_at) > STALE_MS) {
      await supabase.from("leads").update({ callback_status: "failed" }).eq("id", lead.id);
      results.push({ leadId: lead.id, ok: false, error: "Callback time passed more than a day ago" });
      continue;
    }

    // A throw here would leave this lead "calling" for good and skip the rest of the batch,
    // which belongs to other businesses; record it as a failed callback and carry on.
    const placed = await place(supabase, {
      leadId: lead.id,
      businessId: lead.business_id,
      aiEmployeeId: lead.ai_employee_id,
      name: lead.name,
      phone: lead.phone,
      enquiry: lead.enquiry,
      callContext: lead.waiting_for_line
        ? undefined
        : lead.status === "new"
          ? heldFirstCallContext(lead.callback_at, lead.businesses?.timezone)
          : callbackContext(lead.callback_at, lead.businesses?.timezone, now),
    }).catch(async (err: unknown) => {
      console.error("[Callbacks] Could not call back lead", lead.id, err);
      // Recorded in call_failures like the failures placeCallForLead returns.
      // recordCallFailure never throws.
      await recordCallFailure(supabase, {
        businessId: lead.business_id,
        aiEmployeeId: lead.ai_employee_id,
        leadId: lead.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return { ok: false as const, error: "Could not place the callback" };
    });

    // Only from "calling": the new call's result may already have scheduled another callback.
    // A number the owner has since blocked loses its callback rather than showing it as failed.
    // Lines still busy: it stays due, for the next run.
    const waiting = !placed.ok && "waiting" in placed && placed.waiting === true;
    const status = placed.ok ? "done" : waiting ? "scheduled" : "doNotCall" in placed && placed.doNotCall ? null : "failed";
    await supabase
      .from("leads")
      .update({ callback_status: status, ...(lead.waiting_for_line && !waiting ? { waiting_for_line: false } : {}) })
      .eq("id", lead.id)
      .eq("callback_status", "calling");
    results.push({ leadId: lead.id, ok: placed.ok, ...(placed.ok ? {} : { error: placed.error }) });
  }
  return results;
}

/**
 * Callbacks left "calling" by a run that died while placing them, for the scheduler. One whose call
 * went out (a call row saved since it was claimed) is done; one whose call never went out is
 * scheduled again, for the next run to place. Answers how many it released.
 */
export async function releaseStuckCallbacks(supabase: AdminClient, now = new Date()): Promise<number> {
  const { data: stuck, error } = await supabase
    .from("leads")
    .select("id, updated_at")
    .eq("callback_status", "calling")
    .lt("updated_at", new Date(now.getTime() - STUCK_MS).toISOString())
    .order("updated_at", { ascending: true })
    .limit(BATCH);
  if (error || !stuck?.length) return 0;

  let released = 0;
  for (const lead of stuck) {
    // The claim is the lead's last change before the call is placed, so a call since then is its call.
    const claimedSince = new Date(Date.parse(lead.updated_at) - 60_000).toISOString();
    const { data: placed } = await supabase.from("call_attempts").select("id").eq("lead_id", lead.id).gte("created_at", claimedSince).limit(1);
    const { data: done } = await supabase
      .from("leads")
      .update({ callback_status: placed?.length ? "done" : "scheduled" })
      .eq("id", lead.id)
      .eq("callback_status", "calling")
      .eq("updated_at", lead.updated_at)
      .select("id");
    if (done?.length) {
      released++;
      console.warn(`[Callbacks] lead ${lead.id} was stuck calling; ${placed?.length ? "its call went out" : "scheduled again"}`);
    }
  }
  return released;
}
