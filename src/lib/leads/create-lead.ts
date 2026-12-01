import type { SupabaseClient } from "@supabase/supabase-js";

import { canPlaceCall } from "@/lib/billing/credits";
import { agentVoiceId, keepCallVoice, voiceRate } from "@/lib/billing/rates";
import type { Database } from "@/lib/database.types";
import type { Runtime } from "@/lib/engine/switch";
import type { Attribution } from "@/lib/leads/attribution";
import { nextCallingTime, withinCallingHours } from "@/lib/leads/calling-hours";
import { studioAgentPaused } from "@/lib/studio/pause";
import { recordCallFailure } from "@/lib/voice/call-failures";
import { dispatchLeadCall } from "@/lib/voice/dispatch-lead-call";

type AdminClient = SupabaseClient<Database>;

export type NewLead = {
  businessId: string;
  /** Untrusted when it comes from a browser; only used if it belongs to the business. */
  aiEmployeeId?: string | null;
  name: string;
  phone: string;
  email?: string | null;
  enquiry?: string | null;
  source: string;
  utm: Attribution;
  ipHash?: string | null;
  /** Platform id (e.g. a Meta leadgen id) so a redelivered lead is not called twice. */
  externalId?: string | null;
  /** Places the call there whatever the agent runs on; for scripts/engine-call.ts's comparisons. */
  runtime?: Runtime;
  /**
   * When all the business's own lines are busy, the call waits for one as a callback due now
   * (callbacks.ts), unless this is false: a campaign keeps its contact queued instead.
   */
  waitForLine?: boolean;
  /**
   * Outside calling hours (calling-hours.ts) in this time zone, the first call isn't placed now:
   * it waits as a callback for the business's morning. Set for the lead form; null or undefined
   * calls now, as a campaign (which keeps its own window) and a lead ad do.
   */
  callingHoursZone?: string | null;
  /** Told the new lead's id as soon as it's saved, before it's dialled: a campaign links its contact. */
  onLeadSaved?: (leadId: string) => Promise<void>;
};

export type CreateLeadResult =
  // waiting: the business's own lines were all busy, so the call waits for one.
  // scheduledFor: outside calling hours, when the first call will ring instead.
  | { ok: true; leadId: string; called: boolean; duplicate?: false; waiting?: boolean; scheduledFor?: string }
  | { ok: true; leadId: string; called: false; duplicate: true }
  | { ok: false; error: string };

/** The employee that answers for a business: the requested one if it is theirs, else their first. */
export async function resolveEmployeeId(
  supabase: AdminClient,
  businessId: string,
  requested?: string | null
): Promise<string | null> {
  if (requested) {
    const { data } = await supabase
      .from("ai_employees")
      .select("id")
      .eq("id", requested)
      .eq("business_id", businessId)
      .maybeSingle();
    if (data) return data.id;
  }

  const { data } = await supabase
    .from("ai_employees")
    .select("id")
    .eq("business_id", businessId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

/**
 * The one path every lead takes — hosted form, client site or Meta lead ad —
 * so saving, calling and status tracking can never drift between sources.
 * Callers validate and throttle first; this assumes the input is clean.
 */
export async function createLeadAndCall(
  supabase: AdminClient,
  input: NewLead
): Promise<CreateLeadResult> {
  if (input.externalId) {
    const { data: existing } = await supabase
      .from("leads")
      .select("id")
      .eq("business_id", input.businessId)
      .eq("external_id", input.externalId)
      .maybeSingle();
    if (existing) return { ok: true, leadId: existing.id, called: false, duplicate: true };
  }

  const aiEmployeeId = await resolveEmployeeId(supabase, input.businessId, input.aiEmployeeId);

  const { data: lead, error: insertError } = await supabase
    .from("leads")
    .insert({
      business_id: input.businessId,
      ai_employee_id: aiEmployeeId,
      name: input.name,
      phone: input.phone,
      email: input.email ?? null,
      enquiry: input.enquiry ?? null,
      source: input.source,
      utm: input.utm,
      ip_hash: input.ipHash ?? null,
      external_id: input.externalId ?? null,
      status: "new",
    })
    .select("id")
    .single();

  if (insertError || !lead) {
    // A concurrent redelivery can win the race to the unique index; treat it as the duplicate it is.
    if (insertError?.code === "23505" && input.externalId) {
      const { data: existing } = await supabase
        .from("leads")
        .select("id")
        .eq("business_id", input.businessId)
        .eq("external_id", input.externalId)
        .maybeSingle();
      if (existing) return { ok: true, leadId: existing.id, called: false, duplicate: true };
    }
    return { ok: false, error: "Could not record the lead." };
  }

  if (input.onLeadSaved) {
    await input.onLeadSaved(lead.id).catch((err: unknown) => console.error(`[Lead call] lead ${lead.id} saved, but its caller couldn't note it:`, err));
  }

  if (input.callingHoursZone !== undefined && !withinCallingHours(input.callingHoursZone)) {
    const scheduledFor = await callWhenHoursOpen(supabase, lead.id, input.callingHoursZone);
    if (scheduledFor) return { ok: true, leadId: lead.id, called: false, scheduledFor };
    // Couldn't be scheduled: called now rather than never.
  }

  const called = await placeCallForLead(supabase, {
    leadId: lead.id,
    businessId: input.businessId,
    aiEmployeeId,
    name: input.name,
    phone: input.phone,
    enquiry: input.enquiry,
    runtime: input.runtime,
  });
  const waiting = !called.ok && called.waiting === true;
  if (waiting && input.waitForLine !== false) await waitForLine(supabase, lead.id);
  return { ok: true, leadId: lead.id, called: called.ok, waiting };
}

/**
 * Holds a new lead's first call until calling hours: a callback due when the form was sent, which
 * the scheduler places as the business's morning comes (callbacks.ts tells the agent why it's
 * late). Answers when it will ring, or null when it couldn't be saved.
 */
async function callWhenHoursOpen(supabase: AdminClient, leadId: string, timeZone: string | null): Promise<string | null> {
  const now = new Date();
  const { error } = await supabase
    .from("leads")
    .update({ callback_at: now.toISOString(), callback_status: "scheduled" })
    .eq("id", leadId);
  if (error) {
    console.error(`[Lead call] couldn't hold lead ${leadId}'s first call for calling hours: ${error.message}`);
    return null;
  }
  return nextCallingTime(now, timeZone).toISOString();
}

/**
 * Leaves a new lead's first call waiting for a free line on the business's own numbers: a callback
 * due now, which the scheduler places each minute until a line frees (callbacks.ts), marked so the
 * agent isn't told it's a callback.
 */
async function waitForLine(supabase: AdminClient, leadId: string) {
  const { error } = await supabase
    .from("leads")
    .update({ waiting_for_line: true, callback_at: new Date().toISOString(), callback_status: "scheduled" })
    .eq("id", leadId);
  if (error) console.error(`[Lead call] couldn't leave lead ${leadId} waiting for a line: ${error.message}`);
}

export type CallTarget = {
  leadId: string;
  businessId: string;
  aiEmployeeId: string | null;
  name: string;
  phone: string;
  enquiry?: string | null;
  /** Why this call, passed to the agent; set for callbacks. */
  callContext?: string;
  runtime?: Runtime;
};

/**
 * `doNotCall` when the number is on the business's do-not-call list, and `waiting` when all the
 * business's own lines were busy (or paused), neither of which is a failure.
 */
export type PlaceCallResult = { ok: true; attemptId: string } | { ok: false; error: string; doNotCall?: boolean; waiting?: boolean };

/**
 * Dials an already-saved lead and records the attempt. Campaign retries come
 * straight here so a second try adds a call to the same lead, not a new lead.
 */
export async function placeCallForLead(supabase: AdminClient, target: CallTarget): Promise<PlaceCallResult> {
  // The owner's do-not-call list holds for every call placed for them: new leads, campaigns and
  // callbacks alike. Not a failure, so nothing goes to call_failures.
  const { data: blocked } = await supabase
    .from("do_not_call")
    .select("phone")
    .eq("business_id", target.businessId)
    .eq("phone", target.phone)
    .maybeSingle();
  if (blocked) return { ok: false, error: "This number is on your do-not-call list.", doNotCall: true };

  const failed = async (error: string) => {
    // Callers don't surface this (the hosted form only says whether a call was placed), so
    // log it and record it in call_failures.
    console.error("[Lead call] Could not call lead", target.leadId, error);
    await recordCallFailure(supabase, {
      businessId: target.businessId,
      aiEmployeeId: target.aiEmployeeId,
      leadId: target.leadId,
      error,
    });
    return { ok: false as const, error };
  };

  if (target.aiEmployeeId && (await studioAgentPaused(supabase, target.aiEmployeeId))) {
    return failed("The agent for this lead is paused. Resume it in the Studio to call again.");
  }

  // The voice the call is priced by when Cartesia can't say which one the agent speaks.
  const publishedVoice = target.aiEmployeeId ? await agentVoiceId(supabase, target.aiEmployeeId, "published") : null;

  const result = await dispatchLeadCall({
    aiEmployeeId: target.aiEmployeeId,
    customerName: target.name,
    phoneNumber: target.phone,
    reason: target.enquiry ?? undefined,
    leadId: target.leadId,
    callContext: target.callContext,
    businessId: target.businessId,
    runtime: target.runtime,
    // Out of credit is not the lead's fault: the lead stays "new" so the owner can still call by hand.
    // Checked at the rate of the voice the call is kept and charged at.
    beforeDial: async (voiceId) => canPlaceCall(supabase, target.businessId, await voiceRate(supabase, voiceId ?? publishedVoice)),
  });

  // The caller decides how it waits (createLeadAndCall, campaigns, callbacks); nothing failed.
  if (!result.success && result.wait) return { ok: false, error: result.error, waiting: true };

  if (!result.success || !result.attemptId) {
    // No call was placed (e.g. the voice account is out of balance), so the lead keeps its status:
    // "unreachable" would tell the owner the customer did not answer. They can still call by hand.
    return failed(result.success ? "No call id returned" : result.error);
  }

  const row = {
    lead_id: target.leadId,
    business_id: target.businessId,
    attempt_id: result.attemptId,
    status: "dispatched" as const,
    // Only set when the call took one of the business's own lines, which needs phase 52 anyway.
    ...(result.phoneNumberId ? { phone_number_id: result.phoneNumberId } : {}),
  };
  const save = () => supabase.from("call_attempts").insert(row).select("id").single();
  // The call is already ringing, so a failed save is tried once more rather than the call dropped.
  let { data: attempt, error: saveError } = await save();
  if (saveError && saveError.code !== "23505") ({ data: attempt, error: saveError } = await save());
  // 23505: an earlier try did land, its answer lost on the way back.
  if (saveError?.code === "23505") {
    ({ data: attempt } = await supabase.from("call_attempts").select("id").eq("attempt_id", result.attemptId).maybeSingle());
  }
  if (saveError && !attempt) {
    // Its result then finds no row: Cartesia's webhook saves it under the lead (by the lead id the
    // call carries), and the engine's worker keeps retrying its report. Loud, so it can be traced.
    console.error(
      `[Lead call] CALL ${result.attemptId} IS LIVE BUT ITS ROW WASN'T SAVED (lead ${target.leadId}, business ${target.businessId}): ${saveError.message}`
    );
  }
  // The call keeps the voice Cartesia had on the agent as it dialled, so a Go live during the call
  // doesn't re-price it; the published voice when Cartesia couldn't say.
  if (attempt) await keepCallVoice(supabase, { table: "call_attempts", id: attempt.id }, result.voiceId ?? publishedVoice);
  await supabase.from("leads").update({ status: "calling" }).eq("id", target.leadId);
  return { ok: true, attemptId: result.attemptId };
}
