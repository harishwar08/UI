import type { SupabaseClient } from "@supabase/supabase-js";

import { chargeCall } from "@/lib/billing/credits";
import { onCampaignCallFinished } from "@/lib/campaigns/engine";
import type { CallAttempt, CallTranscriptTurn, Database } from "@/lib/database.types";
import { deliverCallResult } from "@/lib/delivery/deliver";
import { addVisitToCalendar } from "@/lib/google/visits";
import { calendarVisitsOn, publishedActions, visitsFromAnalysis, type Actions } from "@/lib/studio/agent-actions";
import { suggestFromCall } from "@/lib/studio/moments";
import { loadQualityCriteria } from "@/lib/studio/quality";
import type { CallDetails } from "@/lib/voice/call-details";
import { sanitizeCaptureFields } from "@/lib/voice/capture-fields";
import { analyzeCall, type CallAnalysis } from "@/lib/voice/summarize-call";
import { addTranscriptVersions } from "@/lib/voice/translate-transcript";
import { sendCallFollowup } from "@/lib/whatsapp/send-call-followup";

type AdminClient = SupabaseClient<Database>;

/**
 * A finished call in our own terms. Each voice provider maps its webhook or run
 * record onto this, so analysis, billing, campaigns and delivery never see a
 * provider's shape.
 */
export type CallResult = {
  status: Exclude<CallAttempt["status"], "dispatched">;
  /** Whole seconds. */
  duration: number | null;
  failureReason: string | null;
  interactionId: string | null;
  transcript: CallTranscriptTurn[] | null;
  /** Whatever the provider's agent extracted during the call. */
  finalVariables: Record<string, unknown> | null;
  /** End reason, channel, metrics; null when the provider reports none. */
  details?: CallDetails | null;
  /** When the call started (ISO), so a callback time the customer gave can be worked out. */
  startedAt?: string | null;
  /** Our AI employee whose agent took the call, when the provider says which; else the lead's own. */
  aiEmployeeId?: string | null;
};

export type RecordableAttempt = Pick<CallAttempt, "id" | "lead_id">;

/** The AI employee whose agent took the call: the one the provider named, else the lead's own. */
async function callEmployee(
  supabase: AdminClient,
  attempt: RecordableAttempt,
  result: Pick<CallResult, "aiEmployeeId">
): Promise<string | null> {
  if (result.aiEmployeeId) return result.aiEmployeeId;
  const { data: lead } = await supabase.from("leads").select("ai_employee_id").eq("id", attempt.lead_id).maybeSingle();
  return lead?.ai_employee_id ?? null;
}

/**
 * The published actions of the agent that took the call. Null when it has no published Studio
 * config, or they can't be read.
 */
async function callActions(supabase: AdminClient, employeeId: string | null): Promise<Actions | null> {
  if (!employeeId) return null;
  return publishedActions(supabase, employeeId).catch((err: Error) => {
    console.warn(`[Call result] ${err.message}; the call is handled as before the Studio`);
    return null;
  });
}

const LEAD_STATUS_BY_CALL_STATUS = {
  connected: "contacted",
  no_answer: "unreachable",
  busy: "unreachable",
  failed: "unreachable",
} as const;

type CallToAnalyse = Pick<CallResult, "transcript" | "finalVariables" | "startedAt" | "aiEmployeeId">;

/** Analyses a call with what the owner set at the time of it: fields to capture, time zone, visits, quality list. */
async function analyseWithSettings(supabase: AdminClient, attempt: RecordableAttempt, call: CallToAnalyse): Promise<CallAnalysis> {
  const { data: lead } = await supabase
    .from("leads")
    .select("ai_employees(capture_fields), businesses(timezone)")
    .eq("id", attempt.lead_id)
    .maybeSingle();
  const joined = lead as {
    ai_employees: { capture_fields: unknown } | null;
    businesses: { timezone: string | null } | null;
  } | null;
  const captureFields = sanitizeCaptureFields(joined?.ai_employees?.capture_fields);
  const employeeId = await callEmployee(supabase, attempt, call);
  const [actions, quality] = await Promise.all([
    callActions(supabase, employeeId),
    // What a good call does; a call that can't read it is analysed without marks.
    employeeId
      ? loadQualityCriteria(supabase, employeeId).catch((err: Error) => {
          console.warn(`[Call result] ${err.message}; the call isn't marked`);
          return null;
        })
      : null,
  ]);

  return analyzeCall(
    call.transcript,
    call.finalVariables,
    captureFields,
    { startedAt: call.startedAt, timeZone: joined?.businesses?.timezone },
    { visits: visitsFromAnalysis(actions), quality: quality ?? [] }
  );
}

function analysisColumns(analysis: CallAnalysis) {
  return {
    summary: analysis.summary,
    visit_requested: analysis.visitRequested,
    preferred_visit_at: analysis.preferredVisitAt,
    outcome: analysis.outcome,
    sentiment: analysis.sentiment,
    unanswered_questions: analysis.unansweredQuestions,
    topics: analysis.topics,
    captured: analysis.captured,
  };
}

/**
 * What the analysis found beyond the call's own row: quality marks, the WhatsApp ask and, unless
 * `callback` is false, the callback. Each is saved apart from the row, so a database without the
 * phase 41, 27 or 21 columns still keeps the call.
 */
async function saveAnalysisExtras(supabase: AdminClient, attempt: RecordableAttempt, analysis: CallAnalysis, { callback = true } = {}) {
  if (analysis.quality) {
    const { error } = await supabase.from("call_attempts").update({ quality: analysis.quality }).eq("id", attempt.id);
    if (error) console.warn("[Call result] Quality marks not saved:", error.message);
  }
  if (analysis.whatsappRequested !== null) {
    const { error } = await supabase
      .from("call_attempts")
      .update({ whatsapp_requested: analysis.whatsappRequested, whatsapp_request: analysis.whatsappRequest })
      .eq("id", attempt.id);
    if (error) console.warn("[Call result] WhatsApp request not saved:", error.message);
  }
  if (callback && analysis.callbackAt) {
    const { error } = await supabase
      .from("leads")
      .update({ callback_at: analysis.callbackAt, callback_status: "scheduled" })
      .eq("id", attempt.lead_id);
    if (error) console.warn("[Call result] Callback not scheduled:", error.message);
  }
}

/**
 * Analyses a finished call and saves it onto its attempt and lead. Returns false
 * when an earlier delivery of the same call already saved it, so the follow-up
 * work runs once per call. Throws when the save fails, so the caller can answer
 * with an error and the provider retries instead of the call being lost.
 * A call the model couldn't analyse is saved without an outcome; reanalyseMissedCalls picks it up.
 */
export async function recordCallResult(
  supabase: AdminClient,
  attempt: RecordableAttempt,
  result: CallResult
): Promise<boolean> {
  const analysis = await analyseWithSettings(supabase, attempt, result);

  const { data: saved, error } = await supabase
    .from("call_attempts")
    .update({
      status: result.status,
      interaction_id: result.interactionId,
      duration: result.duration,
      failure_reason: result.failureReason,
      transcript: result.transcript,
      final_variables: result.finalVariables,
      ...analysisColumns(analysis),
    })
    .eq("id", attempt.id)
    .eq("status", "dispatched")
    .select("id");

  if (error) throw new Error(`Could not save call result for attempt ${attempt.id}: ${error.message}`);
  if (!saved?.length) return false;

  // Apart from the save above, so a database without the phase 20 column still keeps the call.
  if (result.details) {
    const { error: detailsError } = await supabase
      .from("call_attempts")
      .update({ call_details: result.details })
      .eq("id", attempt.id);
    if (detailsError) console.warn("[Call result] Details not saved:", detailsError.message);
  }

  await supabase
    .from("leads")
    .update({ status: LEAD_STATUS_BY_CALL_STATUS[result.status] ?? "contacted" })
    .eq("id", attempt.lead_id);

  await saveAnalysisExtras(supabase, attempt, analysis);
  return true;
}

// Groq's free tier writes 1,000 tokens a minute, so when calls end close together it turns some
// analyses away. Each tick tries a few of those calls again, newest first (their follow-ups are
// still due), for a day.
const REANALYSE_WITHIN_MS = 24 * 60 * 60 * 1000;
const REANALYSE_PER_TICK = 3;
// The WhatsApp follow-up and the callback were promised on the call, so they still go out this late.
const FOLLOW_UP_WITHIN_MS = 2 * 60 * 60 * 1000;

/**
 * Analyses again the picked-up calls saved without an outcome because the model was busy or down,
 * then runs what waited on it: the callback, the WhatsApp follow-up and the booked visit, for calls
 * recent enough (FOLLOW_UP_WITHIN_MS) unless `followUps` is false. A call the model turns away again
 * waits for the next run; being turned away costs no tokens. A call is saved only while it has no
 * outcome, so two runs at once never send its follow-ups twice. `left` counts the ones turned away.
 */
export async function reanalyseMissedCalls(
  supabase: AdminClient,
  { since = new Date(Date.now() - REANALYSE_WITHIN_MS), limit = REANALYSE_PER_TICK, followUps = true } = {}
): Promise<{ analysed: number; left: number }> {
  const { data: calls, error } = await supabase
    .from("call_attempts")
    .select("id, lead_id, transcript, final_variables, created_at")
    .eq("status", "connected")
    .is("outcome", null)
    .not("transcript", "is", null)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.warn("[Reanalyse] Calls not read:", error.message);
    return { analysed: 0, left: 0 };
  }

  let analysed = 0;
  let left = 0;
  for (const call of calls ?? []) {
    const analysis = await analyseWithSettings(supabase, call, {
      transcript: call.transcript,
      finalVariables: call.final_variables,
      startedAt: call.created_at,
      aiEmployeeId: null,
    });
    if (!analysis.outcome) {
      left++;
      continue;
    }

    const { data: saved } = await supabase
      .from("call_attempts")
      .update(analysisColumns(analysis))
      .eq("id", call.id)
      .is("outcome", null)
      .select("id");
    // Another run saved it first, and sent what follows.
    if (!saved?.length) continue;
    analysed++;

    const recent = followUps && Date.now() - Date.parse(call.created_at) < FOLLOW_UP_WITHIN_MS;
    await saveAnalysisExtras(supabase, call, analysis, { callback: recent });
    console.info(`[Reanalyse] Attempt ${call.id}: ${analysis.outcome}`);
    if (!recent) continue;
    try {
      const followup = await sendCallFollowup(supabase, call.id);
      if (followup.sent) console.info(`[WhatsApp] Follow-up sent for attempt ${call.id} after reanalysis`);
    } catch (err) {
      console.error("[WhatsApp] Follow-up failed for attempt", call.id, err);
    }
    try {
      const employeeId = await callEmployee(supabase, call, { aiEmployeeId: null });
      if (calendarVisitsOn(await callActions(supabase, employeeId))) await addVisitToCalendar(supabase, call.id);
    } catch (err) {
      console.error("[Google Calendar] Failed for attempt", call.id, err);
    }
  }
  return { analysed, left };
}

// Charges missed in the last two days are put right; afterCallRecorded charges within seconds, so
// a call this long uncharged lost its charge (a restart dropped the work after the answer).
const CHARGE_WITHIN_MS = 48 * 60 * 60 * 1000;
const CHARGE_AFTER_MS = 5 * 60 * 1000;
const CHARGE_PER_TICK = 20;

/**
 * Charges the connected calls with talk time that were never charged, for the scheduler. chargeCall
 * is safe to run again: the ledger's unique call_attempt_id makes a second charge a no-op, and a
 * call with a charge already noted is skipped. Answers how many it charged.
 */
export async function chargeMissedCalls(supabase: AdminClient, now = Date.now()): Promise<number> {
  const { data: calls, error } = await supabase
    .from("call_attempts")
    .select("id, lead_id")
    .eq("status", "connected")
    .gt("duration", 0)
    .is("charge_paise", null)
    .gte("created_at", new Date(now - CHARGE_WITHIN_MS).toISOString())
    .lt("updated_at", new Date(now - CHARGE_AFTER_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(CHARGE_PER_TICK);
  if (error) {
    console.warn("[Billing] Uncharged calls not read:", error.message);
    return 0;
  }

  let charged = 0;
  for (const call of calls ?? []) {
    try {
      await chargeCall(supabase, call.id, await callEmployee(supabase, call, { aiEmployeeId: null }));
      charged++;
    } catch (err) {
      console.error("[Billing] Failed to charge missed attempt", call.id, err);
    }
  }
  if (charged) console.info(`[Billing] ${charged} call(s) charged that missed their charge`);
  return charged;
}

/**
 * Billing, campaign progress, the WhatsApp follow-up, the booked visit in Google Calendar, result
 * delivery, the transcript's readable versions and, for a Studio agent, what the owner could teach
 * it from the call. Each step is independent, so one failing never stops the others.
 */
export async function afterCallRecorded(supabase: AdminClient, attempt: RecordableAttempt, result: CallResult) {
  const employeeId = await callEmployee(supabase, attempt, result).catch(() => null);
  try {
    // A call with no rate kept on it is priced by the agent that took it.
    await chargeCall(supabase, attempt.id, employeeId);
  } catch (err) {
    console.error("[Billing] Failed to charge attempt", attempt.id, err);
  }
  try {
    // Frees the campaign's line and schedules a retry if nobody picked up.
    await onCampaignCallFinished(supabase, attempt.lead_id, result.status);
  } catch (err) {
    console.error("[Campaigns] Failed to update contact for attempt", attempt.id, err);
  }
  try {
    // Early, since the caller was promised it right after the call.
    const followup = await sendCallFollowup(supabase, attempt.id);
    if (followup.sent) console.info(`[WhatsApp] Follow-up sent for attempt ${attempt.id} (${followup.files} file(s))`);
    else if (followup.reason !== "the caller did not ask for WhatsApp") {
      console.info(`[WhatsApp] No follow-up for attempt ${attempt.id}: ${followup.reason}`);
    }
  } catch (err) {
    console.error("[WhatsApp] Follow-up failed for attempt", attempt.id, err);
  }
  try {
    // A Studio agent whose calendar visits are off books none; the visit still shows on the lead.
    const calendar = calendarVisitsOn(await callActions(supabase, employeeId))
      ? await addVisitToCalendar(supabase, attempt.id)
      : ({ added: false, failed: false, reason: "calendar visits are off for this agent" } as const);
    if (!calendar.added) {
      if (calendar.failed) console.warn(`[Google Calendar] Visit not added for attempt ${attempt.id}: ${calendar.reason}`);
    } else if (calendar.event !== "kept") console.info(`[Google Calendar] Visit ${calendar.event} for attempt ${attempt.id}`);
  } catch (err) {
    console.error("[Google Calendar] Failed for attempt", attempt.id, err);
  }
  try {
    await deliverCallResult(supabase, attempt.id);
  } catch (err) {
    console.error("[Result delivery] Failed for attempt", attempt.id, err);
  }
  let transcript = result.transcript;
  try {
    // Late and apart from the analysis, which shares the model's rate limit and matters more.
    // A call this misses reads as said until npm run calls:resync fills it in.
    const versions = await addTranscriptVersions(result.transcript);
    if (versions?.some((turn) => turn.english)) {
      const { error } = await supabase.from("call_attempts").update({ transcript: versions }).eq("id", attempt.id);
      if (error) throw new Error(error.message);
      transcript = versions;
    }
  } catch (err) {
    console.error("[Transcript versions] Failed for attempt", attempt.id, err);
  }
  if (result.status !== "connected") return;
  try {
    // Last: it helps the owner later, and quotes read best with the English lines in.
    const review = employeeId ? await suggestFromCall(supabase, { attemptId: attempt.id, employeeId, transcript }) : { skipped: "no agent" };
    if ("added" in review && review.added) console.info(`[Call review] ${review.added} suggestion(s) for attempt ${attempt.id}`);
  } catch (err) {
    console.error("[Call review] Failed for attempt", attempt.id, err);
  }
}
