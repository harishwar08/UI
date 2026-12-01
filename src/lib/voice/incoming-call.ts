import type { SupabaseClient } from "@supabase/supabase-js";

import { agentVoiceId, keepCallVoice } from "@/lib/billing/rates";
import type { AgentOwner } from "@/lib/cartesia/agents";
import type { Database } from "@/lib/database.types";
import { toE164 } from "@/lib/phone";
import type { RecordableAttempt } from "@/lib/voice/call-result";

type AdminClient = SupabaseClient<Database>;

/**
 * A call nobody on our side placed, to an agent linked to a client: saved as a lead with one
 * attempt so it shows in that client's Calls like any other. `from` is the caller's number, or
 * anything else for a browser preview. The attempt's unique call id makes a second save of the
 * same call (a redelivered Cartesia event) find this attempt instead of adding a second lead.
 * Cartesia's webhook saves its incoming calls here once they end; our engine as they start, with
 * the business's own number that was rung, if it was one (docs/11).
 */
export async function saveIncomingCall(
  supabase: AdminClient,
  callId: string,
  from: string,
  owner: AgentOwner | null,
  phoneNumberId?: string
): Promise<RecordableAttempt | null> {
  if (!owner) return null;

  const phone = /^\+?\d{6,15}$/.test(from) ? (toE164(from) ?? from) : null;
  const { data: lead } = await supabase
    .from("leads")
    .insert({
      business_id: owner.businessId,
      ai_employee_id: owner.employeeId,
      name: phone ? "Inbound caller" : "Browser preview",
      phone: phone ?? "Browser preview",
      source: phone ? "inbound_call" : "browser_test",
      status: "calling",
    })
    .select("id")
    .single();
  if (!lead) return null;

  const { data: attempt, error } = await supabase
    .from("call_attempts")
    .insert({ lead_id: lead.id, business_id: owner.businessId, attempt_id: callId, status: "dispatched", phone_number_id: phoneNumberId ?? null })
    .select("id, lead_id")
    .single();
  if (attempt) {
    // No dial of ours read this call's voice, so it keeps the voice the agent is live with now.
    await keepCallVoice(supabase, { table: "call_attempts", id: attempt.id }, await agentVoiceId(supabase, owner.employeeId, "published"));
    return attempt;
  }

  // 23505: a concurrent delivery of the same event saved this call first.
  await supabase.from("leads").delete().eq("id", lead.id);
  if (error?.code !== "23505") return null;
  const { data: existing } = await supabase.from("call_attempts").select("id, lead_id").eq("attempt_id", callId).maybeSingle();
  return existing;
}
