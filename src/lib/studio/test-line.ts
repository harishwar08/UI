/**
 * "Call my phone" test calls all ring from the platform's number, whose phone company carries only
 * so many calls at once (PLATFORM_LINES, 3 on Vobiz today). With sign-ups open, many owners may
 * test at the same moment; past the limit a test call is told the line is busy instead of failing
 * at the phone company. Counted from the test calls already recorded, so nothing new is stored.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { isEngineCall, readEngineTestState } from "@/lib/engine/test-call-state";

type AdminClient = SupabaseClient<Database>;

export const TEST_LINE_BUSY =
  "Every test line is on a call right now. Try again in a minute, or talk to your agent in the browser, which is free.";

// Longer than a test call lasts; one whose end never came in stops counting after this.
const TEST_CALL_WINDOW_MINUTES = 10;

/** How many calls the platform's number carries at once: PLATFORM_LINES, or 3. */
export function platformLines(): number {
  const n = Number(process.env.PLATFORM_LINES);
  return Number.isInteger(n) && n > 0 ? n : 3;
}

/** Whether another test call can ring from the platform's number now. A failed read lets it try. */
export async function testLineFree(supabase: AdminClient, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - TEST_CALL_WINDOW_MINUTES * 60_000).toISOString();
  const { data, error } = await supabase
    .from("studio_test_calls")
    .select("provider_call_id, engine_state")
    .eq("kind", "test_call")
    .is("billed_at", null)
    .gte("created_at", since);
  if (error) {
    console.warn(`[Studio] couldn't count the test calls in progress: ${error.message}`);
    return true;
  }
  const inProgress = (data ?? []).filter((row) => !isEngineCall(row.provider_call_id) || readEngineTestState(row.engine_state)?.status !== "ended").length;
  return inProgress < platformLines();
}
