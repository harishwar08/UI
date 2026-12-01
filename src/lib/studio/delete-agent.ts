/**
 * Deleting an agent from Agents Studio. The agent row goes, and with it (ON DELETE CASCADE) its
 * Studio config, versions, Agent Memory (facts, rules, documents and their passages) and test
 * calls. What it did stays: its leads and calls belong to the business, and the credits they
 * used are the business's ledger, so Calls, Leads and Usage & credits keep them, without its name.
 *
 * Before the row goes, nothing may call for it again: its campaigns end and its scheduled
 * callbacks are dropped, since both would otherwise fall to the business's oldest agent
 * (resolveEmployeeId) and reach people with another agent's script. An agent on a call is left
 * alone until the call ends.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { clearAgentKnowledge } from "@/lib/cartesia/agent-knowledge";
import type { Database } from "@/lib/database.types";
import { removeDocumentPhotos } from "@/lib/rag/photo-store";

type AdminClient = SupabaseClient<Database>;

// As the top bar counts live calls: a call with no result after this long lost its webhook.
const LIVE_CALL_MAX_MS = 30 * 60_000;

export type DeleteAgentResult = { ok: true; name: string } | { ok: false; error: string; status: number };

export async function deleteAgent(
  supabase: AdminClient,
  owner: { businessId: string; employeeId: string },
  now = new Date()
): Promise<DeleteAgentResult> {
  const { businessId, employeeId } = owner;
  const { data: agent } = await supabase
    .from("ai_employees")
    .select("id, name, cartesia_agent_id")
    .eq("id", employeeId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (!agent) return { ok: false, error: "This agent was already deleted. Reload the page.", status: 404 };

  const { count: onCall, error: callError } = await supabase
    .from("call_attempts")
    .select("id, leads!inner(ai_employee_id)", { count: "exact", head: true })
    .eq("business_id", businessId)
    .eq("status", "dispatched")
    .gte("created_at", new Date(now.getTime() - LIVE_CALL_MAX_MS).toISOString())
    .eq("leads.ai_employee_id", employeeId);
  if (callError) return { ok: false, error: "Couldn't check the agent's calls, so nothing was deleted. Try again.", status: 500 };
  if (onCall) return { ok: false, error: `${agent.name} is on a call right now. Delete it once the call ends.`, status: 409 };

  const { error: campaignError } = await supabase
    .from("campaigns")
    .update({ status: "completed" })
    .eq("ai_employee_id", employeeId)
    .in("status", ["draft", "running", "paused"]);
  if (campaignError) return { ok: false, error: "Couldn't stop the agent's campaigns, so nothing was deleted. Try again.", status: 500 };

  const { error: callbackError } = await supabase
    .from("leads")
    .update({ callback_status: "failed" })
    .eq("ai_employee_id", employeeId)
    .eq("callback_status", "scheduled");
  if (callbackError) return { ok: false, error: "Couldn't cancel the agent's callbacks, so nothing was deleted. Try again.", status: 500 };

  // Read before the cascade takes them: their photos sit in storage, outside the database.
  const { data: documents } = await supabase.from("knowledge_documents").select("id, business_id").eq("ai_employee_id", employeeId);

  const { error } = await supabase.from("ai_employees").delete().eq("id", employeeId).eq("business_id", businessId);
  if (error) return { ok: false, error: "Couldn't delete the agent. Try again.", status: 500 };

  for (const doc of documents ?? []) await removeDocumentPhotos(supabase, doc);
  // Its Cartesia copy serves no one now, so it loses the documents, as a deleted client's do; its script stays.
  if (agent.cartesia_agent_id) await clearAgentKnowledge(supabase, agent.cartesia_agent_id);
  return { ok: true, name: agent.name };
}
