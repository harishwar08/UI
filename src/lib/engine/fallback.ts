/**
 * The engine's fallback (docs/10, E4): a lead call the engine couldn't place goes out on the
 * agent's Cartesia copy instead, under the same call row, so the lead is still called and the
 * owner sees one call. Three ways a call gets here:
 *   - the worker took it but couldn't start it (no agent, a crash before dialling, a job queued
 *     while no worker ran) and says so in its report (retry_on_cartesia);
 *   - no worker took it at all: the minute tick finds its dispatch still waiting in LiveKit;
 *   - the worker died before it could have dialled, without reporting: the minute tick finds its
 *     job failed or its agent gone from the room.
 * A call that rang, was busy or went unanswered is the lead's answer, not the engine's fault,
 * and is never placed twice. Each move is claimed on the row first (phase 59), so the report and
 * the tick can never both move one call and ring the lead twice.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { AgentDispatchClient, RoomServiceClient } from "livekit-server-sdk";

import { canPlaceCall } from "@/lib/billing/credits";
import { agentVoiceId, voiceRate } from "@/lib/billing/rates";
import { LEAD_ID_VARIABLE } from "@/lib/cartesia/client";
import type { Database, Json } from "@/lib/database.types";
import { engineAgentName, type EngineJob } from "@/lib/engine/dispatch";
import { noteMovedToCartesia } from "@/lib/engine/watch";
import { releaseLine } from "@/lib/numbers/lines";
import { afterCallRecorded, recordCallResult, type CallResult } from "@/lib/voice/call-result";
import { dispatchLeadCall } from "@/lib/voice/dispatch-lead-call";

type AdminClient = SupabaseClient<Database>;

type Attempt = { id: string; lead_id: string; business_id: string; attempt_id: string };

/** What the engine was asked to do: the job's metadata, or the same fields from the worker's report. */
export type EngineJobInfo = Pick<EngineJob, "employee_id" | "phone_number" | "variables">;

/** How a move went: placed on Cartesia, not placed (and saved as failed), or already being moved by someone else. */
export type MoveOutcome = "moved" | "not_placed" | "taken";

// A dispatch nobody took within this long has no worker coming for it.
const UNTAKEN_MS = 60_000;
// How long the engine lets the lead's phone ring (voice-agent's dial timeout, with a little
// slack). A worker that died later than this after taking the call may have been answered with
// its "live" word lost, so the call isn't placed again.
const RING_TIMEOUT_MS = 50_000;
// livekit.JobStatus; the SDK doesn't export the enum.
const JS_PENDING = 0;
const JS_RUNNING = 1;
const JS_FAILED = 3;
// livekit.ParticipantInfo.Kind.
const SIP_KIND = 3;
const AGENT_KIND = 4;
// Older calls are past saving: the lead would be rung long after the moment.
const RESCUE_WITHIN_MS = 15 * 60_000;
// A call still without a report this long after it was placed lost it: the longest call the
// engine runs is ten minutes (ENGINE_MAX_CALL_SECS), and the worker retries its report for a while.
const REPORT_LOST_MS = 20 * 60_000;
// Past this the call's dispatch isn't asked about any more: whatever LiveKit still lists, the call is over.
const REPORT_GIVE_UP_MS = 2 * 60 * 60_000;
// Calls older than this aren't swept: their follow-ups (delivery, campaign retries) would only
// surprise the owner this late, and their lead may have moved on since.
const SWEEP_WITHIN_MS = 48 * 60 * 60_000;
const SWEEP_BATCH = 20;

// PostgREST's "no such function" and Postgres's: before phase 59 is pushed.
function missingFunction(error: { code?: string } | null): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/**
 * Claims the move of an engine call to Cartesia: true for the one caller that gets it. A call
 * already being moved, moved, or answered on the engine can't be claimed. Throws when the
 * database can't say, so the call is left for the next try rather than risked twice.
 */
async function claimEngineMove(supabase: AdminClient, attemptId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("claim_engine_move", { p_attempt_id: attemptId });
  if (error && missingFunction(error)) {
    console.warn(`[Engine] ${attemptId}: phase 59 isn't pushed, so the move isn't claimed first`);
    return true;
  }
  if (error) throw new Error(`Couldn't claim ${attemptId}'s move to Cartesia: ${error.message}`);
  return data === true;
}

/** Puts a claimed move back, when it couldn't go ahead, so the next tick can try it again. */
async function releaseEngineMove(supabase: AdminClient, attemptId: string, was: string | null) {
  const { error } = await supabase
    .from("call_attempts")
    .update({ call_details: was ? { engine: { status: was, at: new Date().toISOString() } } : null })
    .eq("attempt_id", attemptId)
    .eq("status", "dispatched");
  if (error) console.error(`[Engine] ${attemptId}: couldn't put back its claimed move: ${error.message}`);
}

/**
 * Places the call on Cartesia and moves the row onto Cartesia's call id, where its webhook will
 * find it. When Cartesia can't place it either (or the business is out of credit), the call is
 * saved as failed with both reasons. `withdraw` runs once the move is claimed and before the lead
 * is dialled: the tick uses it to take the engine's dispatch and room down, so a worker starting
 * late, or a half-started SIP leg, can't ring the lead as well.
 */
export async function moveCallToCartesia(
  supabase: AdminClient,
  attempt: Attempt,
  job: EngineJobInfo,
  engineError: string,
  options: { withdraw?: () => Promise<void>; was?: string | null } = {}
): Promise<MoveOutcome> {
  if (!(await claimEngineMove(supabase, attempt.attempt_id))) {
    console.info(`[Engine] ${attempt.attempt_id} is already being moved or was answered; not placed again`);
    return "taken";
  }
  if (options.withdraw) {
    try {
      await options.withdraw();
    } catch (err) {
      // The engine's leg may still be up: dialling now could ring the lead twice.
      await releaseEngineMove(supabase, attempt.attempt_id, options.was ?? null);
      throw err;
    }
  }

  // Cartesia calls from the platform's number, so a line taken on the business's own is given back.
  await releaseLine(supabase, attempt.attempt_id);
  const v = job.variables;
  // The voice the call is priced by when Cartesia can't say which one the agent speaks.
  const publishedVoice = await agentVoiceId(supabase, job.employee_id, "published").catch(() => null);
  const placed = await dispatchLeadCall({
    aiEmployeeId: job.employee_id,
    customerName: v.lead_name,
    phoneNumber: job.phone_number,
    reason: v.lead_enquiry,
    leadId: v[LEAD_ID_VARIABLE] || attempt.lead_id,
    callContext: v.call_context || undefined,
    businessId: attempt.business_id,
    runtime: "cartesia",
    // The same check every lead call gets, so a business out of credit isn't rung on Cartesia
    // either. This call's own row is already counted as in flight, so it isn't counted twice.
    beforeDial: async (voiceId) =>
      canPlaceCall(supabase, attempt.business_id, await voiceRate(supabase, voiceId ?? publishedVoice), { excludeAttemptId: attempt.id }),
  });
  // Counted either way, for the engine's alert email (watch.ts).
  await noteMovedToCartesia(supabase, attempt.attempt_id, engineError);
  if (!placed.success) {
    console.error(`[Engine] ${attempt.attempt_id} couldn't move to Cartesia: ${placed.error}`);
    const result = {
      status: "failed" as const,
      duration: null,
      failureReason: `${engineError} Cartesia couldn't place it either: ${placed.error}`.slice(0, 500),
      interactionId: attempt.attempt_id,
      transcript: null,
      finalVariables: null,
      aiEmployeeId: job.employee_id,
    };
    if (await recordCallResult(supabase, attempt, result)) await afterCallRecorded(supabase, attempt, result);
    return "not_placed";
  }

  const { data } = await supabase
    .from("call_attempts")
    .update({
      attempt_id: placed.attemptId,
      call_details: { engine: { status: "moved", at: new Date().toISOString(), to: placed.attemptId } },
    })
    .eq("id", attempt.id)
    .eq("attempt_id", attempt.attempt_id)
    .eq("status", "dispatched")
    .select("id");
  if (!data?.length) console.error(`[Engine] ${attempt.attempt_id} moved to Cartesia as ${placed.attemptId}, but its row had already changed`);
  else console.info(`[Engine] ${attempt.attempt_id} moved to Cartesia as ${placed.attemptId}: ${engineError}`);
  return "moved";
}

/**
 * Where a lead call stands on the engine, as its worker says (/api/engine/calls/progress): taken,
 * or answered. Kept on the row until the report replaces the details, for the rescue below. A
 * call already claimed for Cartesia keeps that claim: a late word can't reopen it.
 */
export async function saveEngineLeadProgress(supabase: AdminClient, callId: string, status: "ringing" | "live"): Promise<boolean> {
  const { data: noted, error } = await supabase.rpc("note_engine_progress", { p_attempt_id: callId, p_status: status });
  if (!error) {
    if (noted === true) return true;
    // Not saved: no such call, or one being moved. The route answers 404 only for the first.
    const { data: row } = await supabase.from("call_attempts").select("id").eq("attempt_id", callId).eq("status", "dispatched").maybeSingle();
    return Boolean(row);
  }
  if (!missingFunction(error)) console.warn(`[Engine] ${callId}: progress not saved through phase 59: ${error.message}`);
  const { data } = await supabase
    .from("call_attempts")
    .update({ call_details: { engine: { status, at: new Date().toISOString() } } })
    .eq("attempt_id", callId)
    .eq("status", "dispatched")
    .select("id");
  return Boolean(data?.length);
}

function engineProgress(details: Json | null): { status: string | null; at: number | null } {
  const engine = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>).engine : null;
  const fields = engine && typeof engine === "object" ? (engine as Record<string, unknown>) : {};
  const at = typeof fields.at === "string" ? Date.parse(fields.at) : NaN;
  return { status: typeof fields.status === "string" ? fields.status : null, at: Number.isFinite(at) ? at : null };
}

/** A LiveKit timestamp in ms, whether it came in seconds, ms or ns; null when unset. */
function livekitTimeMs(value: bigint | number | undefined): number | null {
  const n = Number(value ?? 0);
  if (!n) return null;
  if (n > 1e17) return Math.round(n / 1e6);
  if (n > 1e14) return Math.round(n / 1e3);
  if (n > 1e11) return n;
  return n * 1000;
}

function liveKit(): { dispatches: AgentDispatchClient; rooms: RoomServiceClient } | null {
  const url = process.env.LIVEKIT_URL?.trim();
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !key || !secret) return null;
  return { dispatches: new AgentDispatchClient(url, key, secret), rooms: new RoomServiceClient(url, key, secret) };
}

/** Takes an engine call's dispatch and room down. The room going takes any SIP leg in it with it. */
async function withdrawEngineCall(lk: NonNullable<ReturnType<typeof liveKit>>, callId: string, dispatchId: string) {
  await lk.dispatches.deleteDispatch(dispatchId, callId).catch((err: Error) => {
    // Gone already is what we wanted; the room's deletion below settles the rest.
    console.warn(`[Engine] ${callId}: dispatch not deleted (${err.message})`);
  });
  try {
    await lk.rooms.deleteRoom(callId);
  } catch (err) {
    const message = (err as Error).message ?? "";
    if (!/not.?found|does not exist/i.test(message)) throw err;
  }
}

/**
 * Saves an engine call that won't be placed again. A lead who answered on the engine counts as
 * reached ("connected", with no talk time to bill), so a campaign doesn't ring them again;
 * otherwise it failed.
 */
async function recordEngineEnd(supabase: AdminClient, attempt: Attempt, reached: boolean, failureReason: string) {
  const result: CallResult = {
    status: reached ? "connected" : "failed",
    duration: null,
    failureReason,
    interactionId: attempt.attempt_id,
    transcript: null,
    finalVariables: null,
  };
  await releaseLine(supabase, attempt.attempt_id);
  if (await recordCallResult(supabase, attempt, result)) await afterCallRecorded(supabase, attempt, result);
}

/**
 * Engine calls stuck without a report, for the minute tick:
 *   - no worker took it: the move is claimed, the dispatch and room are withdrawn, so a worker
 *     starting later can't ring the lead a second time, and the call goes out on Cartesia;
 *   - the worker that took it died (its job failed, or its agent left the call's room) before it
 *     could report: one that can't have rung yet goes out on Cartesia the same way. One the lead
 *     answered, one whose phone leg is still in the room, and one taken longer ago than the phone
 *     rings (its "live" word may have been lost) are saved instead and never placed again, so
 *     nobody is rung twice.
 * Answers how many it moved to Cartesia.
 */
export async function rescueUntakenEngineCalls(supabase: AdminClient): Promise<number> {
  const lk = liveKit();
  if (!lk) return 0;

  const now = Date.now();
  const { data: attempts } = await supabase
    .from("call_attempts")
    .select("id, lead_id, business_id, attempt_id, call_details")
    .eq("status", "dispatched")
    .like("attempt_id", "eng_%")
    .lt("created_at", new Date(now - UNTAKEN_MS).toISOString())
    .gt("created_at", new Date(now - RESCUE_WITHIN_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(20);
  if (!attempts?.length) return 0;

  let moved = 0;
  for (const attempt of attempts) {
    try {
      const progress = engineProgress(attempt.call_details);
      // Being moved by the worker's report right now, or already moved.
      if (progress.status === "moving" || progress.status === "moved") continue;
      // LiveKit also lists an unnamed automatic dispatch on every room, which our named worker never takes.
      const dispatch = (await lk.dispatches.listDispatch(attempt.attempt_id)).find((d) => d.agentName === engineAgentName());
      // No dispatch means the room is gone, which a call that ran also leaves behind: not placed
      // again. A report that never comes is saved by sweepLostEngineReports.
      if (!dispatch) continue;
      // LiveKit makes a pending job with no worker while none takes it.
      const held = dispatch.state?.jobs.find((job) => job.state?.workerId || (job.state?.status ?? JS_PENDING) !== JS_PENDING);
      let why = "No engine worker took the call.";
      if (held) {
        const status = held.state?.status;
        if (status !== JS_FAILED && status !== JS_RUNNING) continue;
        // A job's status can stay "running" after its worker died; the worker's agent leaving the
        // room is the surer sign (a missed heartbeat can just be a network blip).
        const people = await lk.rooms.listParticipants(attempt.attempt_id);
        const dead = status === JS_FAILED || !people.some((p) => p.kind === AGENT_KIND);
        // Still running, or finished and reporting.
        if (!dead) continue;

        const reached = progress.status === "live";
        // The lead's phone leg still in the room: it's ringing or answered, with nobody to talk.
        const onThePhone = people.some((p) => p.kind === SIP_KIND);
        // When the worker took it: its "ringing" word, else LiveKit's start of the job. Unknown reads as long ago.
        const takenAt = progress.at ?? livekitTimeMs(held.state?.startedAt);
        const mayHaveRung = takenAt === null || now - takenAt > RING_TIMEOUT_MS;
        if (reached || onThePhone || mayHaveRung) {
          await withdrawEngineCall(lk, attempt.attempt_id, dispatch.id);
          const reason = reached
            ? "The engine stopped during the call, so it couldn't be saved."
            : "The engine stopped after it began calling, so the call wasn't placed again in case the lead had answered.";
          await recordEngineEnd(supabase, attempt, reached, reason);
          continue;
        }
        why = "The engine stopped before the call was answered.";
      }
      const job = JSON.parse(dispatch.metadata || "{}") as Partial<EngineJob>;
      if (!job.employee_id || !job.phone_number) continue;
      const info = { employee_id: job.employee_id, phone_number: job.phone_number, variables: job.variables ?? {} };
      const outcome = await moveCallToCartesia(supabase, attempt, info, why, {
        withdraw: () => withdrawEngineCall(lk, attempt.attempt_id, dispatch.id),
        was: progress.status,
      });
      if (outcome === "moved") moved += 1;
    } catch (err) {
      console.error(`[Engine] couldn't check ${attempt.attempt_id}:`, err);
    }
  }
  return moved;
}

/**
 * Engine calls whose report never came (the platform was down as the call ended, say), for the
 * minute tick: still "dispatched" long after any call could have ended, with no dispatch left in
 * LiveKit. Saved so the lead, the campaign and the owner's list move on: as reached when the
 * worker said the lead answered (no campaign retry for someone who was spoken to), else failed.
 * Answers how many it saved.
 */
export async function sweepLostEngineReports(supabase: AdminClient): Promise<number> {
  const now = Date.now();
  const { data: attempts, error } = await supabase
    .from("call_attempts")
    .select("id, lead_id, business_id, attempt_id, call_details, created_at")
    .eq("status", "dispatched")
    .like("attempt_id", "eng_%")
    .lt("created_at", new Date(now - REPORT_LOST_MS).toISOString())
    .gt("created_at", new Date(now - SWEEP_WITHIN_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(SWEEP_BATCH);
  if (error || !attempts?.length) return 0;

  const lk = liveKit();
  let saved = 0;
  for (const attempt of attempts) {
    try {
      if (lk && Date.parse(attempt.created_at) > now - REPORT_GIVE_UP_MS) {
        const dispatch = (await lk.dispatches.listDispatch(attempt.attempt_id)).find((d) => d.agentName === engineAgentName());
        // Its room is still up: a long call, or a worker still trying to report. Asked again next minute.
        if (dispatch) continue;
      }
      const reached = engineProgress(attempt.call_details).status === "live";
      const reason = reached
        ? "The engine's report never arrived, so the call's transcript and length were lost."
        : "The engine's report never arrived.";
      await recordEngineEnd(supabase, attempt, reached, reason);
      saved += 1;
    } catch (err) {
      console.error(`[Engine] couldn't sweep ${attempt.attempt_id}:`, err);
    }
  }
  return saved;
}
