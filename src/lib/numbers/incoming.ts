/**
 * Calls to a business's own number (docs/11, step 3). The number's dispatch rule (trunks.ts,
 * saveNumberIncoming) starts our worker with the number's id, and the platform picks who answers
 * while the phone rings. That's the agent the number is for. For a number given to no agent, it's
 * the business's oldest agent without a number of its own, the agent lead routing picks.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, PhoneNumber } from "@/lib/database.types";
import { NUMBERS_PAUSED } from "@/lib/numbers/lines";

type AdminClient = SupabaseClient<Database>;

export type IncomingPick = { ok: true; number: PhoneNumber; employeeId: string } | { ok: false; error: string; status: number };

export async function pickIncoming(supabase: AdminClient, phoneNumberId: string): Promise<IncomingPick> {
  const { data: number } = await supabase.from("phone_numbers").select("*").eq("id", phoneNumberId).maybeSingle();
  // Removed, or given new details that haven't been tested, since its rule was made.
  if (!number || number.status === "new") return { ok: false, error: "That number isn't connected any more.", status: 404 };
  if (number.status === "paused") return { ok: false, error: NUMBERS_PAUSED, status: 409 };
  // The owner turned its incoming calls off on Phone numbers (phase 62).
  if (number.incoming_on === false) return { ok: false, error: "Incoming calls are turned off for this number.", status: 409 };
  if (number.ai_employee_id) return { ok: true, number, employeeId: number.ai_employee_id };

  const [{ data: agents }, { data: given }] = await Promise.all([
    supabase.from("ai_employees").select("id").eq("business_id", number.business_id).order("created_at", { ascending: true }),
    supabase.from("phone_numbers").select("ai_employee_id").eq("business_id", number.business_id).in("status", ["active", "paused"]),
  ]);
  const withNumber = new Set((given ?? []).map((n) => n.ai_employee_id).filter(Boolean));
  const agent = (agents ?? []).find((a) => !withNumber.has(a.id));
  if (!agent) return { ok: false, error: "No agent answers this number. Choose one under Phone numbers.", status: 404 };
  return { ok: true, number, employeeId: agent.id };
}

/**
 * Holds one of the number's lines for incoming call `callId`, so outgoing calls wait for it. It's
 * released by releaseLine when the call reports, like any other. Never refused: turning a caller
 * away loses the lead, and their phone company already limits the calls that reach the number.
 */
export async function holdLine(supabase: AdminClient, number: Pick<PhoneNumber, "id" | "business_id">, callId: string): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("phone_number_lines").insert({ call_id: callId, phone_number_id: number.id, business_id: number.business_id, taken_at: now });
  if (error) {
    console.warn(`[Numbers] couldn't hold a line on ${number.id} for ${callId}: ${error.message}`);
    return;
  }
  await supabase.from("phone_numbers").update({ last_used_at: now }).eq("id", number.id);
}
