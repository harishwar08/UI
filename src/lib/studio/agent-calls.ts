/**
 * Which of a business's calls an agent made. A business with one agent made them all; with more,
 * a call is the agent's when its lead is.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

type AdminClient = SupabaseClient<Database>;

const LEADS_PER_READ = 100;

/** The calls among `calls` (all the business's) that the agent made. Throws when they can't be told apart. */
export async function agentsCalls<T extends { lead_id: string }>(supabase: AdminClient, businessId: string, employeeId: string, calls: T[]): Promise<T[]> {
  if (!calls.length) return calls;
  const { data: agents, error } = await supabase.from("ai_employees").select("id").eq("business_id", businessId).limit(2);
  if (error) throw new Error(error.message);
  if ((agents?.length ?? 0) <= 1) return calls;
  const leadIds = [...new Set(calls.map((c) => c.lead_id))];
  const mine = new Set<string>();
  for (let i = 0; i < leadIds.length; i += LEADS_PER_READ) {
    const { data: leads, error: leadsError } = await supabase
      .from("leads")
      .select("id")
      .eq("business_id", businessId)
      .eq("ai_employee_id", employeeId)
      .in("id", leadIds.slice(i, i + LEADS_PER_READ));
    if (leadsError) throw new Error(leadsError.message);
    for (const lead of leads ?? []) mine.add(lead.id);
  }
  return calls.filter((c) => mine.has(c.lead_id));
}
