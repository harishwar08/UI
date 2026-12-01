/**
 * Who may open a Studio agent, and what its pages and API read. API routes and pages run on
 * the service-role client, so this is where tenants are kept apart: the business's owner, and
 * an employee that has a Studio config. Everything else reads as not found, so other tenants'
 * ids can't be probed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { canManageBusiness } from "@/lib/auth/access";
import type { SessionContext } from "@/lib/auth/session";
import { canPlaceCall, isBillingEnforcedFor } from "@/lib/billing/credits";
import { agentRatePaise } from "@/lib/billing/rates";
import { whatsAppToolId } from "@/lib/cartesia/whatsapp-tool";
import type { AiEmployee, Database } from "@/lib/database.types";
import { getGoogleConfig } from "@/lib/google/calendar";
import { calendarConnected } from "@/lib/google/visits";
import { callingNumber, type CallingNumber } from "@/lib/numbers/lines";
import type { AgentConfig } from "@/lib/studio/agent-config";
import type { CompileIssue, TrainingInput } from "@/lib/studio/compile";
import { readDrift, type Drift } from "@/lib/studio/drift";
import type { Pronunciation } from "@/lib/studio/pronunciation-rules";
import { prepareAgent } from "@/lib/studio/publish";
import { wantsWhatsAppTool } from "@/lib/whatsapp/briefing";

type AdminClient = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Agents published before publishing set "live" still say "draft"; once published, they're live.
function shownStatus(status: AiEmployee["status"], publishedRevision: number): AiEmployee["status"] {
  return (status === "draft" || status === "testing") && publishedRevision > 0 ? "live" : status;
}

/**
 * Whether the business can pay for this agent's calls: "unlimited" while billing isn't switched
 * on. Priced by the draft's voice, which phone test calls use and going live puts on calls.
 */
async function creditState(supabase: AdminClient, businessId: string, employeeId: string): Promise<StudioAgentView["credit"]> {
  if (!isBillingEnforcedFor(businessId)) return "unlimited";
  return (await canPlaceCall(supabase, businessId, await agentRatePaise(supabase, employeeId, "draft"))).ok ? "ok" : "out";
}

/**
 * Whether what the agent's business actions run through is set up: the business's WhatsApp sends
 * during calls, and its calendar is connected.
 */
async function integrationStates(supabase: AdminClient, employee: { id: string; business_id: string }): Promise<StudioAgentView["integrations"]> {
  const state = (on: boolean): IntegrationState => (on ? "ready" : "setup");
  const [whatsappDuringCall, calendar] = await Promise.all([
    whatsAppToolId() ? wantsWhatsAppTool(supabase, employee).then(state, (): IntegrationState => "unread") : ("unavailable" as const),
    getGoogleConfig() ? calendarConnected(supabase, employee.business_id).then(state, (): IntegrationState => "unread") : ("unavailable" as const),
  ]);
  return { whatsappDuringCall, calendar };
}

/** An agent brought into the Studio that still takes calls with the script it had before (adopt.ts). */
function isLiveFromBefore(row: { published_revision: number; provider_agent_id: string | null }, status: AiEmployee["status"] | undefined): boolean {
  return row.published_revision === 0 && row.provider_agent_id !== null && status === "live";
}

/**
 * "setup": the owner sets it up on the Integrations pages; "unavailable": this platform doesn't
 * offer it yet; "unread": it couldn't be checked just now.
 */
export type IntegrationState = "ready" | "setup" | "unavailable" | "unread";

/** What the agent page needs: the draft, enough to compile it in the browser, and its publish state. */
export type StudioAgentView = {
  employeeId: string;
  employeeName: string;
  status: AiEmployee["status"];
  business: { name: string; industry: string | null };
  training: TrainingInput[];
  draft: AgentConfig;
  revision: number;
  publishedRevision: number;
  publishedAt: string | null;
  // The compiled hash that went live. A checked transfer number changes what the draft compiles
  // to without a new revision, so the editor compares hashes too.
  publishedHash: string | null;
  // The business's checked transfer numbers (E.164) and whether transfers are switched on: the
  // browser compiles with them, so its prompt and hash match the server's.
  verifiedNumbers: string[];
  transfersLive: boolean;
  // The checked numbers couldn't be read, so verifiedNumbers is empty for now and says nothing.
  numbersUnread: boolean;
  // How the business's agents say words, which the browser compiles with too; empty and unread
  // when they couldn't be read.
  pronunciations: Pronunciation[];
  pronunciationsUnread: boolean;
  // Problems that block a publish of this draft, as the server's compiler sees it.
  errors: CompileIssue[];
  callsLastWeek: number;
  // Live with the script it had before the Studio, which a first publish here replaces.
  liveFromBefore: boolean;
  // The agent new leads go to when it isn't this one: the business's first agent (create-lead.ts).
  newLeadsGoTo: string | null;
  // The version callers hear; null before the first publish that kept one (versions.ts).
  liveVersion: number | null;
  // What the drift watch found changed on the live agent outside the platform; null when it matches.
  drift: Drift | null;
  credit: "unlimited" | "ok" | "out";
  // The number its lead calls go out from (lines.ts), read when the page loads.
  callingNumber: CallingNumber;
  // What the Actions tab's business actions need from the business, read when the page loads.
  integrations: { whatsappDuringCall: IntegrationState; calendar: IntegrationState };
};

/** The employee's business id when the caller may use the Studio on it, or null. */
export async function studioAccess(supabase: AdminClient, session: SessionContext, employeeId: string): Promise<string | null> {
  if (!UUID.test(employeeId)) return null;
  const [{ data: row }, { data: employee }] = await Promise.all([
    supabase.from("agent_configs").select("business_id").eq("ai_employee_id", employeeId).maybeSingle(),
    supabase.from("ai_employees").select("business_id").eq("id", employeeId).maybeSingle(),
  ]);
  if (!row || !employee || employee.business_id !== row.business_id) return null;
  return (await canManageBusiness(supabase, session, row.business_id)) ? row.business_id : null;
}

/**
 * An agent made before the Studio that the caller may bring into it (adopt.ts): an AI employee
 * of a business they own, with no Studio config yet. Null otherwise, so other tenants' ids read
 * as not found. Reading it changes nothing.
 */
export async function adoptableAgent(
  supabase: AdminClient,
  session: SessionContext,
  employeeId: string
): Promise<{ name: string; businessId: string; callsLastWeek: number } | null> {
  if (!UUID.test(employeeId)) return null;
  const [{ data: employee }, { data: row }] = await Promise.all([
    supabase.from("ai_employees").select("name, business_id").eq("id", employeeId).maybeSingle(),
    supabase.from("agent_configs").select("ai_employee_id").eq("ai_employee_id", employeeId).maybeSingle(),
  ]);
  if (!employee || row) return null;
  if (!(await canManageBusiness(supabase, session, employee.business_id))) return null;
  const calls = await callsLastWeek(supabase, employee.business_id);
  return { name: employee.name, businessId: employee.business_id, callsLastWeek: calls.get(employeeId) ?? 0 };
}

export async function loadStudioView(supabase: AdminClient, employeeId: string): Promise<StudioAgentView | { error: string }> {
  const prepared = await prepareAgent(supabase, employeeId);
  if ("error" in prepared) return prepared;
  const { row, employee, business, training, draft, compiled, verifiedNumbers, numbersUnread, transfersLive, pronunciations, pronunciationsUnread } = prepared;
  const [calls, { data: first }, { data: version }, credit, integrations, number] = await Promise.all([
    callsLastWeek(supabase, row.business_id),
    supabase.from("ai_employees").select("id, name").eq("business_id", row.business_id).order("created_at", { ascending: true }).limit(1).maybeSingle(),
    supabase.from("ai_versions").select("version_number").eq("ai_employee_id", employeeId).eq("status", "live").order("version_number", { ascending: false }).limit(1).maybeSingle(),
    creditState(supabase, row.business_id, employeeId),
    integrationStates(supabase, employee),
    callingNumber(supabase, row.business_id, employeeId),
  ]);
  return {
    employeeId,
    employeeName: employee.name,
    status: shownStatus(employee.status, row.published_revision),
    business,
    training,
    draft,
    revision: row.draft_revision,
    publishedRevision: row.published_revision,
    publishedAt: row.published_at,
    publishedHash: row.published_hash,
    verifiedNumbers,
    transfersLive,
    numbersUnread,
    pronunciations,
    pronunciationsUnread,
    errors: compiled.errors,
    callsLastWeek: calls.get(employeeId) ?? 0,
    liveFromBefore: isLiveFromBefore(row, employee.status),
    newLeadsGoTo: first && first.id !== employeeId ? first.name : null,
    liveVersion: version?.version_number ?? null,
    // Undefined until the phase 38 migration is pushed.
    drift: readDrift(row.drift),
    credit,
    callingNumber: number,
    integrations,
  };
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** How many calls each agent of a business placed in the last 7 days, answered or not. */
export async function callsLastWeek(supabase: AdminClient, businessId: string): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const { data: attempts } = await supabase
    .from("call_attempts")
    .select("lead_id")
    .eq("business_id", businessId)
    .gte("created_at", new Date(Date.now() - WEEK_MS).toISOString())
    .limit(5000);
  const perLead = new Map<string, number>();
  for (const a of attempts ?? []) perLead.set(a.lead_id, (perLead.get(a.lead_id) ?? 0) + 1);

  const ids = [...perLead.keys()];
  // A few hundred ids per request keeps the query string short.
  for (let i = 0; i < ids.length; i += 200) {
    const { data: leads } = await supabase.from("leads").select("id, ai_employee_id").in("id", ids.slice(i, i + 200));
    for (const lead of leads ?? []) {
      if (lead.ai_employee_id) counts.set(lead.ai_employee_id, (counts.get(lead.ai_employee_id) ?? 0) + (perLead.get(lead.id) ?? 0));
    }
  }
  return counts;
}

/** The Studio agents of one business, newest edit first, for the agent list. */
export async function listStudioAgents(supabase: AdminClient, businessId: string) {
  const { data: rows } = await supabase
    .from("agent_configs")
    .select("ai_employee_id, draft_revision, published_revision, provider_agent_id, published_at, updated_at")
    .eq("business_id", businessId)
    .order("updated_at", { ascending: false });
  if (!rows?.length) return [];
  const [{ data: employees }, calls] = await Promise.all([
    supabase
      .from("ai_employees")
      .select("id, name, status")
      .in(
        "id",
        rows.map((r) => r.ai_employee_id)
      ),
    callsLastWeek(supabase, businessId),
  ]);
  const byId = new Map((employees ?? []).map((e) => [e.id, e]));
  return rows.map((r) => ({
    id: r.ai_employee_id,
    name: byId.get(r.ai_employee_id)?.name ?? "Agent",
    status: shownStatus(byId.get(r.ai_employee_id)?.status ?? "draft", r.published_revision),
    callsLastWeek: calls.get(r.ai_employee_id) ?? 0,
    published: r.published_revision > 0,
    liveFromBefore: isLiveFromBefore(r, byId.get(r.ai_employee_id)?.status),
    unpublishedChanges: r.draft_revision !== r.published_revision,
    publishedAt: r.published_at,
    updatedAt: r.updated_at,
  }));
}
