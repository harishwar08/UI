import type { CallAttempt, CallTranscriptTurn } from "@/lib/database.types";
import { getBusinessLeads, type LeadWithCalls } from "@/lib/data/leads";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { campaignOf } from "@/lib/leads/attribution";
import { createClient } from "@/lib/supabase/server";

import type { AnalyticsData, CallRow, TranscriptTurn } from "./types";

const LEAD_LIMIT = 1000;

function turnsOf(transcript: CallTranscriptTurn[] | null): TranscriptTurn[] {
  return (transcript ?? []).map((t) => ({
    role: t.role,
    text: t.script ?? t.en_text,
    english: t.english ?? null,
    start: t.start ?? t.at ?? null,
    end: t.end ?? null,
  }));
}

/** The agent's average reply time: from the end of each caller turn to the start of the agent's answer. */
function latencyOf(turns: TranscriptTurn[]): number | null {
  const gaps: number[] = [];
  for (let i = 1; i < turns.length; i += 1) {
    const prev = turns[i - 1]!;
    const cur = turns[i]!;
    if (prev.role === "user" && cur.role === "agent" && prev.end !== null && cur.start !== null && cur.start >= prev.end) {
      gaps.push((cur.start - prev.end) * 1000);
    }
  }
  return gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null;
}

function rowOf(lead: LeadWithCalls, attempt: CallAttempt, agents: Map<string, string>, campaignByLead: Map<string, string>): CallRow {
  const turns = turnsOf(attempt.transcript);
  const agentId = lead.ai_employee_id;
  return {
    id: attempt.id,
    attemptId: attempt.attempt_id,
    interactionId: attempt.interaction_id,
    leadId: lead.id,
    leadName: lead.name,
    phone: lead.phone,
    source: lead.source,
    agentId,
    agentName: (agentId && agents.get(agentId)) || "Agent",
    campaign: campaignByLead.get(lead.id) ?? campaignOf(lead.utm) ?? null,
    callType: lead.source === "inbound_call" ? "Inbound" : "Outbound",
    status: attempt.status,
    duration: attempt.duration ?? 0,
    failureReason: attempt.failure_reason,
    outcome: attempt.outcome,
    sentiment: attempt.sentiment,
    summary: attempt.summary,
    topics: attempt.topics ?? [],
    unanswered: attempt.unanswered_questions ?? [],
    captured: (attempt.captured ?? []).filter((c) => c.value !== null).map((c) => ({ label: c.label, value: String(c.value) })),
    visitRequested: Boolean(attempt.visit_requested),
    latencyMs: latencyOf(turns),
    turns,
    createdAt: attempt.created_at,
  };
}

/** Campaign names by the lead each campaign contact turned into. */
async function campaignsByLead(businessId: string): Promise<{ names: string[]; byLead: Map<string, string> }> {
  const supabase = await createClient();
  const byLead = new Map<string, string>();
  if (!supabase) return { names: [], byLead };
  const [campaigns, contacts] = await Promise.all([
    supabase.from("campaigns").select("id, name").eq("business_id", businessId),
    supabase.from("campaign_contacts").select("campaign_id, lead_id, phone").eq("business_id", businessId),
  ]);
  const nameById = new Map(((campaigns.data ?? []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name]));
  for (const contact of (contacts.data ?? []) as Array<{ campaign_id: string; lead_id: string | null }>) {
    const name = nameById.get(contact.campaign_id);
    if (name && contact.lead_id) byLead.set(contact.lead_id, name);
  }
  return { names: [...nameById.values()], byLead };
}

/** Every call the owner's business made or took, newest first, ready for the Monitor pages. */
export async function loadAnalytics(userId: string): Promise<AnalyticsData> {
  const workspace = await getOwnerWorkspace(userId);
  const business = workspace.primaryBusiness;
  const agents = workspace.aiEmployees.map((a) => ({ id: a.id, name: a.name }));
  if (!business) return { businessName: "Workspace", agents, campaigns: [], calls: [] };

  const [leads, campaigns] = await Promise.all([getBusinessLeads(business.id, LEAD_LIMIT), campaignsByLead(business.id)]);
  const agentNames = new Map(agents.map((a) => [a.id, a.name]));
  const calls = leads
    .flatMap((lead) => (lead.call_attempts ?? []).map((attempt) => rowOf(lead, attempt, agentNames, campaigns.byLead)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const named = new Set([...campaigns.names, ...calls.map((c) => c.campaign).filter((c): c is string => Boolean(c))]);

  return { businessName: business.name, agents, campaigns: [...named].sort(), calls };
}
