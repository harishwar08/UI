/**
 * Test calls: the preview agent (preview.ts) rings the number the owner types, so they hear their
 * unsaved edits on a real call while callers keep the published version. A test call uses credits
 * like any call (test-call-charges.ts) but never becomes a lead or a call attempt; it is recorded so
 * its transcript can be shown, read from Cartesia while the owner watches, and so it can be billed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { canPlaceCall } from "@/lib/billing/credits";
import { LOWEST_RATE_PAISE, rateLabel, tierNameAtRate, VOICE_TIERS } from "@/lib/billing/plans";
import { keepCallVoice, voiceRate } from "@/lib/billing/rates";
import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders, placeCartesiaCall } from "@/lib/cartesia/client";
import type { CartesiaCall } from "@/lib/cartesia/webhook";
import type { Database } from "@/lib/database.types";
import { agentRuntime, engineHasRoom } from "@/lib/engine/switch";
import { engineTestCallState, startEngineTestCall } from "@/lib/engine/test-call";
import { isEngineCall } from "@/lib/engine/test-call-state";
import { sanitizeAgentConfig } from "@/lib/studio/agent-config";
import { sampleValues, type CompileIssue, type SampleLead } from "@/lib/studio/compile";
import { markTesting } from "@/lib/studio/pause";
import { syncPreviewAgent } from "@/lib/studio/preview";
import { settleTestCall, settleTestCalls } from "@/lib/studio/test-call-charges";
import { TEST_LINE_BUSY, testLineFree } from "@/lib/studio/test-line";
import type { TranscriptLine } from "@/lib/studio/practice";
import { indianMobile, readTestPhone } from "@/lib/studio/test-phone";
import { takeStudioUse, refusalFor } from "@/lib/studio/usage";

type AdminClient = SupabaseClient<Database>;

export type TestCallStart =
  | { ok: true; callId: string }
  | { ok: false; error: string; status: number; needsPhone?: boolean; needsCredits?: boolean; errors?: CompileIssue[] };

export const TEST_CALL_NEEDS_CREDITS = "You're out of credits. Buy credits to make test calls, or talk to your agent in the browser, which is free.";

/** A refusal when the balance pays a minute in a cheaper voice, but not in this one. */
function voiceNeedsCredits(ratePaise: number): string {
  const voice = tierNameAtRate(ratePaise);
  return `There isn't enough credit for a minute in ${voice ? `a ${voice} voice` : "this voice"} (${rateLabel(ratePaise)}). Buy credits, switch to a ${VOICE_TIERS.natural.name} voice, or talk to your agent in the browser, which is free.`;
}

/** The voice a test call rings in: the draft's, as syncPreviewAgent puts it on the test copy. */
async function testCallVoiceId(supabase: AdminClient, employeeId: string, draft: unknown): Promise<string> {
  if (draft != null) return sanitizeAgentConfig(draft).voice.voiceId;
  const { data } = await supabase.from("agent_configs").select("draft").eq("ai_employee_id", employeeId).maybeSingle();
  return sanitizeAgentConfig(data?.draft).voice.voiceId;
}

/** The variables a test call fills: the owner plays the sample lead, at their own number. */
export function testCallVariables(business: { name: string; industry: string | null }, lead: SampleLead | undefined, phone: string): Record<string, string> {
  const values = { ...sampleValues(business, lead), lead_phone: phone, platform_lead_id: "" };
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
}

export async function startTestCall(
  supabase: AdminClient,
  owner: { userId: string; businessId: string },
  employeeId: string,
  draft: unknown,
  lead?: SampleLead,
  toNumber?: string
): Promise<TestCallStart> {
  // The number typed in the panel, rung with no code to check it, as often as the owner likes
  // (30 Oct). A tab opened before then sends none, and rings the number checked before.
  const phone = toNumber === undefined ? ((await readTestPhone(supabase, owner.userId))?.phone ?? null) : indianMobile(toNumber);
  if (!phone) return { ok: false, error: "Type the 10-digit mobile number to ring.", status: 400, needsPhone: true };

  const { data: business } = await supabase.from("businesses").select("name, industry").eq("id", owner.businessId).maybeSingle();
  if (!business) return { ok: false, error: "The business wasn't found.", status: 404 };

  // The last test call's charge first, so the balance checked is the real one. A minute in the voice
  // the call will ring in is checked before it touches the test copy.
  await settleTestCalls(supabase, owner.businessId);
  const rate = await voiceRate(supabase, await testCallVoiceId(supabase, employeeId, draft));
  if (!(await canPlaceCall(supabase, owner.businessId, rate)).ok) {
    // Enough for a cheaper voice: say so, as switching voice lets them test without buying first.
    const cheaper = rate > LOWEST_RATE_PAISE && (await canPlaceCall(supabase, owner.businessId, LOWEST_RATE_PAISE)).ok;
    return { ok: false, error: cheaper ? voiceNeedsCredits(rate) : TEST_CALL_NEEDS_CREDITS, status: 402, needsCredits: true };
  }

  // Before the use is counted, so a busy line doesn't use one up.
  if (!(await testLineFree(supabase))) return { ok: false, error: TEST_LINE_BUSY, status: 429 };

  const use = await takeStudioUse(supabase, owner.businessId, "test_call");
  if (use !== "ok") return { ok: false, ...refusalFor("test_call", use) };

  // An agent on our own engine is tested there, with the draft riding along; Cartesia's test copy
  // takes the call only when no worker has room.
  const variables = testCallVariables(business, lead, phone);
  if ((await agentRuntime(supabase, employeeId)) === "engine" && (await engineHasRoom(supabase))) {
    const engine = await startEngineTestCall(supabase, owner, employeeId, draft, phone, variables);
    if (engine && !engine.ok) return engine;
    if (engine) {
      await markTesting(supabase, employeeId);
      return { ok: true, callId: engine.callId };
    }
  }

  const preview = await syncPreviewAgent(supabase, employeeId, draft);
  if ("error" in preview) return { ok: false, error: preview.error, status: preview.errors ? 400 : 502, errors: preview.errors };

  const call = await placeCartesiaCall({ toNumber: phone, agentId: preview.agentId, variables });
  if (!call.success) {
    console.error(`[Studio] test call for ${employeeId} failed: ${call.error}`);
    return { ok: false, error: "Couldn't place the test call just now. Try again in a moment.", status: 502 };
  }
  const { data: testCall } = await supabase
    .from("studio_test_calls")
    .insert({
      business_id: owner.businessId,
      ai_employee_id: employeeId,
      user_id: owner.userId,
      kind: "test_call",
      phone,
      provider_call_id: call.callId,
    })
    .select("id")
    .single();
  // Priced by the voice it rang with, though a later test or talk puts another voice on the copy.
  if (testCall) await keepCallVoice(supabase, { table: "studio_test_calls", id: testCall.id }, preview.voiceId);
  await markTesting(supabase, employeeId);
  return { ok: true, callId: call.callId };
}

export type TestCallState = { state: "ringing" | "live" | "ended"; seconds: number | null; transcript: TranscriptLine[]; endReason: string | null };

const NOT_ANSWERED = new Set(["dial_no_answer", "dial_timeout", "dial_busy", "dial_failed", "voicemail_detected"]);

/** A test call as Cartesia reports it, in our words. */
export function toTestCallState(call: CartesiaCall, now = new Date()): TestCallState {
  const transcript = (call.transcript ?? [])
    .filter((t) => (t.role === "assistant" || t.role === "user") && t.text?.trim())
    .map((t): TranscriptLine => ({ role: t.role === "assistant" ? "agent" : "caller", text: t.text!.trim() }));
  const start = Date.parse(call.start_time ?? "");
  const end = Date.parse(call.end_time ?? "");
  const ended = call.status === "completed" || call.status === "failed";
  const seconds = start ? Math.max(0, Math.round(((ended && end ? end : now.getTime()) - start) / 1000)) : null;
  const reason = call.end_reason ?? null;
  return {
    state: ended ? "ended" : transcript.length || seconds ? "live" : "ringing",
    seconds: reason && NOT_ANSWERED.has(reason) ? null : seconds,
    transcript,
    endReason: reason && NOT_ANSWERED.has(reason) ? "Not answered" : ended && call.status === "failed" && !transcript.length ? "The call didn't connect" : null,
  };
}

/**
 * A test call this agent made, read from Cartesia or our engine; null when it isn't one of this agent's.
 * `settle: false` reads it without charging it, for a read beside the Studio's poll, so the two never
 * charge the same call at once.
 */
export async function readTestCall(
  supabase: AdminClient,
  businessId: string,
  employeeId: string,
  callId: string,
  { settle = true } = {}
): Promise<TestCallState | null> {
  // "*": settling needs the rate kept on the row, which a database without phase 47 doesn't have.
  const { data: row } = await supabase
    .from("studio_test_calls")
    .select("*")
    .eq("provider_call_id", callId)
    .eq("business_id", businessId)
    .eq("ai_employee_id", employeeId)
    .eq("kind", "test_call")
    .maybeSingle();
  if (!row) return null;
  // The engine's worker settles its test calls as it reports them.
  if (isEngineCall(callId)) return engineTestCallState(row);
  const res = await fetch(`${CARTESIA_API}/agents/calls/${encodeURIComponent(callId)}`, { headers: cartesiaHeaders(), cache: "no-store" });
  // Cartesia may not know the call for a moment after placing it.
  if (res.status === 404) return { state: "ringing", seconds: null, transcript: [], endReason: null };
  if (!res.ok) throw new Error(`Cartesia answered ${res.status}`);
  const call = (await res.json()) as CartesiaCall;
  const state = toTestCallState(call);
  if (settle && state.state === "ended") {
    // Billing must never stop the owner seeing how the call went.
    await settleTestCall(supabase, row, call).catch((err) => console.error(`[Billing] test call ${callId} not settled:`, err));
  }
  return state;
}
