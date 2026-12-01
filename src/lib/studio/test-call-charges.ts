/**
 * Phone test calls use credits like any other call: talk time in whole blocks, nothing when
 * unanswered, at the rate of the draft voice the call used. Talking to the agent in the browser and
 * phone-code calls stay free. Test copies of agents have no webhook, so a test call is settled from
 * Cartesia's record of it: when the Studio sees it end, else the next time the owner starts a test
 * call or opens Usage, or at the daily campaign run. A test call on our own engine is settled when
 * the worker reports it (engine/test-call.ts).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { chargeNote } from "@/lib/billing/credits";
import { billedSeconds, formatTalkTime, talkCharge, VOICE_TIERS } from "@/lib/billing/plans";
import { agentRatePaise } from "@/lib/billing/rates";
import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import { toCallResult, type CartesiaCall } from "@/lib/cartesia/webhook";
import type { Database, StudioTestCall } from "@/lib/database.types";
import { isEngineCall, readEngineTestState } from "@/lib/engine/test-call-state";

type AdminClient = SupabaseClient<Database>;

// Read with "*", so a database without phase 47's rate still reads the row.
type TestCallRow = Pick<StudioTestCall, "id" | "business_id" | "provider_call_id" | "ai_employee_id" | "rate_per_minute_paise">;

// A call Cartesia still doesn't know after this long never happened, so it costs nothing.
const UNKNOWN_CALL_MS = 24 * 3_600_000;
// An engine test call is five minutes at most; one still not reported after this was lost with its worker.
const ENGINE_UNFINISHED_MS = 30 * 60_000;

/** Charges a finished test call once. A call still ringing or talking is left for later. */
export async function settleTestCall(supabase: AdminClient, row: TestCallRow, call: CartesiaCall): Promise<void> {
  if (call.status !== "completed" && call.status !== "failed") return;
  const result = toCallResult({ type: call.status === "failed" ? "call_failed" : "call_completed", call });
  await chargeTalkTime(supabase, row, result.status === "connected" ? result.duration ?? 0 : 0);
}

/** Charges a finished test call once for `talkSeconds` of answered time; 0 when it wasn't answered. */
export async function chargeTalkTime(supabase: AdminClient, row: TestCallRow, talkSeconds: number): Promise<void> {
  const { data: current, error } = await supabase.from("studio_test_calls").select("billed_at").eq("id", row.id).maybeSingle();
  // An error here is a database without phase 43: nothing is billed until it has.
  if (error || !current || current.billed_at) return;

  const seconds = billedSeconds(talkSeconds);
  // The rate kept when the call started; without one, the agent's draft voice now, else Natural.
  const rate =
    row.rate_per_minute_paise ??
    (seconds && row.ai_employee_id ? await agentRatePaise(supabase, row.ai_employee_id, "draft") : VOICE_TIERS.natural.ratePaise);
  await finish(supabase, row, seconds, talkCharge(seconds, rate), rate);
}

async function finish(supabase: AdminClient, row: TestCallRow, seconds: number, charge: number, ratePaise = 0) {
  if (charge > 0) {
    const { error } = await supabase.from("credit_ledger").insert({
      business_id: row.business_id,
      kind: "test_call",
      amount_paise: -charge,
      ref: `test_call:${row.provider_call_id}`,
      note: chargeNote(`${formatTalkTime(seconds)} test call`, ratePaise),
    });
    // 23505: charged already, by a settle that stopped before marking the call.
    if (error && error.code !== "23505") throw error;
  }
  await supabase
    .from("studio_test_calls")
    .update({ seconds, charge_paise: charge, billed_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("billed_at", null);
}

/** Settles the test calls not billed yet: one business's, or everyone's. Answers how many it settled. */
export async function settleTestCalls(supabase: AdminClient, businessId?: string): Promise<number> {
  let query = supabase
    .from("studio_test_calls")
    .select("*")
    .eq("kind", "test_call")
    .is("billed_at", null)
    .order("created_at")
    .limit(25);
  if (businessId) query = query.eq("business_id", businessId);
  const { data: rows, error } = await query;
  if (error || !rows?.length) return 0;

  const settled = await Promise.all(
    rows.map(async (row) => {
      try {
        // Our engine reports its test calls itself (engine/test-call.ts); only ones it never finished are left.
        if (isEngineCall(row.provider_call_id)) {
          const state = readEngineTestState(row.engine_state);
          if (state?.status === "ended") await chargeTalkTime(supabase, row, state.seconds ?? 0);
          else if (Date.now() - Date.parse(row.created_at) > ENGINE_UNFINISHED_MS) await finish(supabase, row, 0, 0);
          else return false;
          return true;
        }
        const res = await fetch(`${CARTESIA_API}/agents/calls/${encodeURIComponent(row.provider_call_id)}`, {
          headers: cartesiaHeaders(),
          cache: "no-store",
          // A slow Cartesia mustn't hold the minute tick; the call is settled on a later run.
          signal: AbortSignal.timeout(10_000),
        });
        if (res.status === 404 && Date.now() - Date.parse(row.created_at) > UNKNOWN_CALL_MS) {
          await finish(supabase, row, 0, 0);
          return true;
        }
        if (!res.ok) return false;
        const call = (await res.json()) as CartesiaCall;
        await settleTestCall(supabase, row, call);
        return call.status === "completed" || call.status === "failed";
      } catch (err) {
        console.error(`[Billing] test call ${row.provider_call_id} not settled:`, err);
        return false;
      }
    })
  );
  return settled.filter(Boolean).length;
}
