/**
 * Studio test calls on our own engine (docs/10, E4), for agents switched to it: the owner hears the
 * engine their leads will hear. The draft goes with the call (studio_test_calls.engine_draft), so
 * there is no test copy to keep in step; like Cartesia's test copy it can't transfer, and runs five
 * minutes at most, but it does send WhatsApp mid-call, as a live call would. Billing and the
 * Studio's view work as for Cartesia's.
 * A talk in the browser (E8) is kept the same way, as kind "talk": the owner's browser joins the
 * call's room instead of a phone ringing, and like a talk on Cartesia it is never charged.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { keepCallVoice } from "@/lib/billing/rates";
import type { Database, Json } from "@/lib/database.types";
import { engineTalkToken, newEngineCallId, placeEngineCall } from "@/lib/engine/dispatch";
import type { EngineCallReport } from "@/lib/engine/result";
import { engineCallResult } from "@/lib/engine/result";
import { readEngineTestState, type EngineTestState } from "@/lib/engine/test-call-state";
import type { CompileIssue } from "@/lib/studio/compile";
import { prepareAgent, publishedVoiceId } from "@/lib/studio/publish";
import { chargeTalkTime } from "@/lib/studio/test-call-charges";
import type { TestCallState } from "@/lib/studio/test-call";
import { voiceAllowed, voiceProblem } from "@/lib/studio/voice-access";

type AdminClient = SupabaseClient<Database>;

// The worker writes "ringing" as it takes the call; none by then means no worker took it.
const UNTAKEN_MS = 90_000;
const NOT_ANSWERED = new Set(["dial_no_answer", "dial_timeout", "dial_busy", "dial_failed", "voicemail_detected"]);

export type EngineTestStart =
  | { ok: true; callId: string; voiceId: string }
  | { ok: false; error: string; status: number; errors?: CompileIssue[] }
  // The engine couldn't take it; Cartesia's test copy can.
  | null;

export type EngineTalkStart =
  | { ok: true; callId: string; url: string; token: string }
  | { ok: false; error: string; status: number; errors?: CompileIssue[] }
  | null;

export async function startEngineTestCall(
  supabase: AdminClient,
  owner: { userId: string; businessId: string },
  employeeId: string,
  draft: unknown,
  phone: string,
  variables: Record<string, string>
): Promise<EngineTestStart> {
  return placeDraftCall(supabase, owner, employeeId, draft, { kind: "test", phone, variables });
}

/**
 * A talk in the browser on the engine: the draft goes to a worker that waits in the call's room,
 * and the browser gets a token for that room alone, good for joining within a minute.
 */
export async function startEngineTalk(
  supabase: AdminClient,
  owner: { userId: string | null; businessId: string },
  employeeId: string,
  draft: unknown,
  variables: Record<string, string>
): Promise<EngineTalkStart> {
  const placed = await placeDraftCall(supabase, owner, employeeId, draft, { kind: "talk", phone: "", variables });
  if (!placed?.ok) return placed;
  const joining = await engineTalkToken(placed.callId, `owner_${placed.callId.slice(4, 12)}`);
  if (!joining) return null;
  return { ok: true, callId: placed.callId, ...joining };
}

async function placeDraftCall(
  supabase: AdminClient,
  owner: { userId: string | null; businessId: string },
  employeeId: string,
  draft: unknown,
  call: { kind: "test" | "talk"; phone: string; variables: Record<string, string> }
): Promise<EngineTestStart> {
  const prepared = await prepareAgent(supabase, employeeId, draft);
  if ("error" in prepared) return { ok: false, error: prepared.error, status: 502 };
  if (prepared.compiled.errors.length) return { ok: false, error: "Fix the problems shown first.", status: 400, errors: prepared.compiled.errors };
  const voiceId = prepared.draft.voice.voiceId;
  const voice = await voiceAllowed(supabase, prepared.row.business_id, voiceId, { already: publishedVoiceId(prepared.row) });
  if (!voice.ok) return { ok: false, error: voiceProblem(voice), status: 400 };

  // Saved before the dispatch: the worker asks for this row's draft as soon as it takes the call.
  const callId = newEngineCallId();
  const { data: row, error } = await supabase
    .from("studio_test_calls")
    .insert({
      business_id: owner.businessId,
      ai_employee_id: employeeId,
      user_id: owner.userId,
      kind: call.kind === "talk" ? "talk" : "test_call",
      phone: call.phone,
      provider_call_id: callId,
      engine_draft: prepared.draft as unknown as Json,
    })
    .select("id")
    .single();
  // A database without phase 48 (or phase 50, for a talk) can't keep the draft: Cartesia's test copy takes it.
  if (error || !row) return null;

  const placed = await placeEngineCall({ employeeId, toNumber: call.phone, variables: call.variables, kind: call.kind, callId });
  if (!placed.success) {
    console.warn(`[Engine] ${call.kind} for ${employeeId}: ${placed.error}; testing on Cartesia instead`);
    await supabase.from("studio_test_calls").delete().eq("id", row.id);
    return null;
  }
  if (call.kind === "test") await keepCallVoice(supabase, { table: "studio_test_calls", id: row.id }, voiceId);
  return { ok: true, callId, voiceId };
}

/** The draft a test call was placed with, for the worker; null when it isn't an engine test call. */
export async function engineTestDraft(supabase: AdminClient, callId: string, employeeId: string): Promise<Json | null> {
  const { data } = await supabase
    .from("studio_test_calls")
    .select("engine_draft")
    .eq("provider_call_id", callId)
    .eq("ai_employee_id", employeeId)
    .maybeSingle();
  return data?.engine_draft ?? null;
}

/** The worker's word on a test call still running: ringing, or live with the transcript so far. */
export async function saveEngineTestProgress(
  supabase: AdminClient,
  callId: string,
  progress: { status: "ringing" | "live"; answered_at: string | null; transcript: EngineTestState["transcript"] }
): Promise<boolean> {
  const { data: row } = await supabase.from("studio_test_calls").select("id, engine_state").eq("provider_call_id", callId).maybeSingle();
  if (!row) return false;
  // A progress update arriving after the report must not reopen the call.
  if (readEngineTestState(row.engine_state)?.status === "ended") return true;
  const state: EngineTestState = { ...progress, seconds: null, end_reason: null, connected: false };
  await supabase.from("studio_test_calls").update({ engine_state: state as unknown as Json }).eq("id", row.id);
  return true;
}

/** A finished engine test call or talk: kept for the Studio to show, and a test call charged. False when it isn't one. */
export async function finishEngineTestCall(supabase: AdminClient, report: EngineCallReport): Promise<boolean> {
  const { data: row } = await supabase.from("studio_test_calls").select("*").eq("provider_call_id", report.call_id).maybeSingle();
  if (!row) return false;
  const result = engineCallResult(report);
  const connected = result.status === "connected";
  const state: EngineTestState = {
    status: "ended",
    answered_at: report.answered_at,
    seconds: connected ? result.duration ?? 0 : null,
    transcript: report.transcript.map((turn) => ({ role: turn.role === "agent" ? "agent" : "caller", text: turn.text })),
    end_reason: report.end_reason || null,
    connected,
  };
  await supabase.from("studio_test_calls").update({ engine_state: state as unknown as Json }).eq("id", row.id);
  // A talk is free, as on Cartesia.
  if (row.kind === "test_call") await chargeTalkTime(supabase, row, state.seconds ?? 0);
  return true;
}

/** An engine test call in the Studio's terms, as toTestCallState gives Cartesia's. */
export function engineTestCallState(row: { created_at: string; engine_state?: Json | null }, now = new Date()): TestCallState {
  const state = readEngineTestState(row.engine_state);
  if (!state) {
    const untaken = now.getTime() - Date.parse(row.created_at) > UNTAKEN_MS;
    return { state: untaken ? "ended" : "ringing", seconds: null, transcript: [], endReason: untaken ? "The call didn't connect" : null };
  }
  if (state.status === "ended") {
    const reason = state.end_reason;
    return {
      state: "ended",
      seconds: state.connected ? state.seconds : null,
      transcript: state.transcript,
      endReason: reason && NOT_ANSWERED.has(reason) ? "Not answered" : !state.connected && !state.transcript.length ? "The call didn't connect" : null,
    };
  }
  const answered = Date.parse(state.answered_at ?? "");
  return {
    state: state.status,
    seconds: state.status === "live" && answered ? Math.max(0, Math.round((now.getTime() - answered) / 1000)) : null,
    transcript: state.transcript,
    endReason: null,
  };
}
