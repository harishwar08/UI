/**
 * What an agent's published Studio config says about the platform's actions around its calls:
 * sending the business's WhatsApp message during a call, and putting an agreed visit into the
 * business's calendar. The live agent runs what was published, so the knowledge sync, a call,
 * the mid-call send and the after-call work all read the published switches, never the draft.
 * An agent with no published Studio config (made before the Studio, or brought in and not yet
 * published) keeps working as it did before.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { sanitizeAgentConfig, type AgentConfig } from "@/lib/studio/agent-config";

type AdminClient = SupabaseClient<Database>;
export type Actions = AgentConfig["actions"];

/** The published actions, or null when the agent has no published Studio config. Throws when they can't be read. */
export async function publishedActions(supabase: AdminClient, employeeId: string): Promise<Actions | null> {
  const { data, error } = await supabase.from("agent_configs").select("published").eq("ai_employee_id", employeeId).maybeSingle();
  if (error) throw new Error(`Couldn't read the agent's published actions: ${error.message}`);
  return data?.published ? sanitizeAgentConfig(data.published).actions : null;
}

/** Whether the agent may send WhatsApp during calls. An agent from before the Studio does as it always has. */
export function whatsappDuringCallOn(actions: Actions | null): boolean {
  return actions ? actions.enabled && actions.whatsappDuringCall : true;
}

/** Whether a visit agreed on a call goes into the calendar. An agent from before the Studio adds the ones its variables carry. */
export function calendarVisitsOn(actions: Actions | null): boolean {
  return actions ? actions.calendarVisits : true;
}

/**
 * Whether the call's analysis works out a visit from what was said. Only Studio agents that book
 * visits get it; an agent from before the Studio books from its own variables, as before.
 */
export function visitsFromAnalysis(actions: Actions | null): boolean {
  return actions?.calendarVisits === true;
}
