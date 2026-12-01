import type { SupabaseClient } from "@supabase/supabase-js";

import { OUT_OF_CREDITS } from "@/lib/billing/credits";
import type { CallFailure, Database } from "@/lib/database.types";

export type CallFailureReason = CallFailure["reason"];

/**
 * Sorts an error from placing a call into a reason the platform's operators can act on. The
 * messages come from our credit check, our Cartesia client's own setting checks, or Cartesia's
 * API (which our client prefixes with "Cartesia API error").
 */
export function classifyCallError(message: string): CallFailureReason {
  if (message === OUT_OF_CREDITS) return "no_credits";
  if (/CARTESIA_[A-Z_]+ is not set/.test(message)) return "settings";
  if (/\(402\)|insufficient|credits|balance|quota/i.test(message)) return "no_balance";
  if (/\((401|403)\)|api key|unauthori[sz]ed|forbidden/i.test(message)) return "auth";
  if (/agent/i.test(message)) return "agent";
  if (/number|phone|e\.164|destination|concurrency/i.test(message)) return "number";
  if (/could not reach|fetch failed|timed? ?out|ECONN|ENOTFOUND/i.test(message)) return "network";
  return "other";
}

/**
 * Records a call that never went out. Never throws: a missing table (before the phase 16
 * migration) or a failed insert must not turn one failure into two.
 */
export async function recordCallFailure(
  supabase: SupabaseClient<Database>,
  failure: { businessId: string; aiEmployeeId: string | null; leadId: string | null; error: string }
): Promise<void> {
  try {
    const { error } = await supabase.from("call_failures").insert({
      business_id: failure.businessId,
      ai_employee_id: failure.aiEmployeeId,
      lead_id: failure.leadId,
      reason: classifyCallError(failure.error),
      message: failure.error.slice(0, 2000),
    });
    if (error) console.warn("[Call failures] Could not record:", error.message);
  } catch (err) {
    console.warn("[Call failures] Could not record:", (err as Error).message);
  }
}
