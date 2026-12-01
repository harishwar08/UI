/**
 * A Studio agent's status outside publishing. A paused agent keeps its draft and its published
 * version but takes no calls: placeCallForLead refuses to dial for it. Only Studio agents pause;
 * an agent from before the Studio keeps calling whatever its status says until it is opened
 * there. A draft becomes "testing" the first time its owner tries it, and publishing makes it live.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

type AdminClient = SupabaseClient<Database>;

export async function studioAgentPaused(supabase: AdminClient, employeeId: string): Promise<boolean> {
  const [{ data: row }, { data: employee }] = await Promise.all([
    supabase.from("agent_configs").select("ai_employee_id").eq("ai_employee_id", employeeId).maybeSingle(),
    supabase.from("ai_employees").select("status").eq("id", employeeId).maybeSingle(),
  ]);
  return Boolean(row) && employee?.status === "paused";
}

/** After a practice chat, check or test call: a draft is now being tested. Any other status stays. */
export async function markTesting(supabase: AdminClient, employeeId: string): Promise<void> {
  const { error } = await supabase.from("ai_employees").update({ status: "testing" }).eq("id", employeeId).eq("status", "draft");
  if (error) console.warn(`[Studio] couldn't mark ${employeeId} as testing: ${error.message}`);
}
