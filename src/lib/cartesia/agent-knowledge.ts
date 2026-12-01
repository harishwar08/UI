import { createHash } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { withAgentLease } from "@/lib/cartesia/agent-lease";
import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import {
  buildKnowledgeSection,
  knowledgeSectionOf,
  mergeKnowledgeSection,
  parseKnowledgeSection,
  withSyncedAt,
  type KnowledgeSection,
} from "@/lib/cartesia/knowledge-section";
import { knowledgeToolId } from "@/lib/cartesia/knowledge-tool";
import { toolIds, whatsAppToolId } from "@/lib/cartesia/whatsapp-tool";
import type { Database } from "@/lib/database.types";
import { calendarConnected } from "@/lib/google/visits";
import { TtlCache } from "@/lib/rag/ttl-cache";
import { publishedActions, visitsFromAnalysis, whatsappDuringCallOn } from "@/lib/studio/agent-actions";
import { CAPTURE_HEADING, captureBriefing, sanitizeCaptureFields } from "@/lib/voice/capture-fields";
import { loadKnowledgeDocs, type KnowledgeDoc, type KnowledgeUsage } from "@/lib/voice/knowledge-bundle";
import { loadWhatsAppBriefing, wantsWhatsAppTool } from "@/lib/whatsapp/briefing";

type AdminClient = SupabaseClient<Database>;
type Employee = { id: string; business_id: string | null; cartesia_agent_id: string | null };

/** Whether an AI employee's agent carries its current documents, as the knowledge meter shows it. */
export type AgentKnowledgeStatus =
  | { state: "not_linked"; usage: KnowledgeUsage | null }
  // Outside the live site nothing is read from or written to agents (see agentSyncEnabled).
  | { state: "live_only"; usage: KnowledgeUsage | null }
  | { state: "synced"; agentId: string; syncedAt: string | null; chars: number; usage: KnowledgeUsage | null }
  | { state: "out_of_date"; agentId: string; usage: KnowledgeUsage | null }
  | { state: "failed"; agentId: string; reason: string; usage: KnowledgeUsage | null };

/** The call variables that carry the knowledge base, for agents whose instructions use them. */
export const KNOWLEDGE_VARIABLES = ["business_description", "knowledge"] as const;

const AGENT_TIMEOUT_MS = 15_000;
// Each sync re-reads the documents after writing and goes again if they changed meanwhile.
const MAX_ROUNDS = 3;

async function cartesiaAgent(agentId: string, update?: unknown) {
  const res = await fetch(`${CARTESIA_API}/v1/agents/${encodeURIComponent(agentId)}`, {
    method: update ? "PATCH" : "GET",
    headers: cartesiaHeaders(),
    body: update ? JSON.stringify(update) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
  });
  const body = await res.json().catch(() => null);
  if (res.status === 404) throw new Error("the agent is not in the Cartesia account the platform uses");
  if (!res.ok) {
    const detail = body?.message || body?.title;
    throw new Error(`Cartesia answered ${res.status} when ${update ? "saving" : "reading"} the agent${detail ? `: ${detail}` : ""}`);
  }
  return body;
}

async function readAgent(agentId: string): Promise<{ instructions: string; initialMessage: string; voiceId: string | null }> {
  const config = (await cartesiaAgent(agentId))?.config;
  if (typeof config?.instructions !== "string") throw new Error("Cartesia sent the agent without its instructions");
  const voiceId = config.audio?.output?.voice_id;
  return {
    instructions: config.instructions,
    initialMessage: typeof config.initial_message === "string" ? config.initial_message : "",
    voiceId: typeof voiceId === "string" && voiceId ? voiceId : null,
  };
}

/**
 * Whether this server may write to agents. Local development shares the live database and the
 * live Cartesia agents, so only the live site syncs, unless a deliberate test sets
 * CARTESIA_SYNC_FROM_DEV=1.
 */
export function agentSyncEnabled(): boolean {
  return process.env.VERCEL_ENV === "production" || process.env.CARTESIA_SYNC_FROM_DEV === "1";
}

async function writeInstructions(agentId: string, instructions: string) {
  if (!agentSyncEnabled()) throw new Error("agent sync runs on the live site only");
  // Only the instructions change; Cartesia keeps the rest of the agent and saves a version to restore.
  await cartesiaAgent(agentId, { config: { instructions }, version_description: "Knowledge synced from the AI Employee platform" });
}

// Syncs of one agent run one after another, so two quick uploads can't write over each other
// with an older document list. Other server instances are covered by the re-read after writing.
const queues = new Map<string, Promise<unknown>>();
function oneAtATime<T>(agentId: string, task: () => Promise<T>): Promise<T> {
  const next = (queues.get(agentId) ?? Promise.resolve()).catch(() => undefined).then(task);
  queues.set(agentId, next);
  next
    .finally(() => {
      if (queues.get(agentId) === next) queues.delete(agentId);
    })
    .catch(() => undefined);
  return next;
}

/** What the employee's agent should find out on its calls, read fresh: the Outcomes tab changes it without a publish. */
async function loadCaptureBriefing(supabase: AdminClient, employeeId: string): Promise<string> {
  const { data, error } = await supabase.from("ai_employees").select("capture_fields").eq("id", employeeId).maybeSingle();
  if (error) throw new Error(`Could not read what to find out on calls: ${error.message}`);
  return captureBriefing(sanitizeCaptureFields(data?.capture_fields));
}

/**
 * What the section is built for, besides the business's own knowledge. The live agent's comes from
 * what it was published with; a publish passes the draft's, and a test passes what it can do.
 */
export type SectionOptions = {
  // Whether the agent may send WhatsApp during calls; without it, only after the call is promised.
  whatsappDuringCall: boolean;
  // Whether a visit agreed on the call goes into the calendar, so the agent says the time back.
  calendarVisits: boolean;
  // Whether the agent can look up documents that didn't fit; a test copy has no tools. Default: the platform has the tool.
  lookupTool?: boolean;
  // Whether the agent has the send_whatsapp tool. Default: the platform has it in Cartesia.
  whatsappTool?: boolean;
};

/** The live agent's options: the switches it was published with. Throws when they can't be read. */
async function liveOptions(supabase: AdminClient, employeeId: string): Promise<SectionOptions> {
  const actions = await publishedActions(supabase, employeeId);
  return { whatsappDuringCall: whatsappDuringCallOn(actions), calendarVisits: visitsFromAnalysis(actions) };
}

export const VISIT_BRIEFING = [
  "VISITS AND APPOINTMENTS:",
  "When the customer agrees a visit or an appointment, say the day and the time back to them clearly before moving on, so it is booked for the right time.",
].join("\n");

/** The visit read-back, for an agent that books visits into a calendar the business has connected. */
async function loadVisitBriefing(supabase: AdminClient, businessId: string | null, on: boolean): Promise<string> {
  return on && businessId && (await calendarConnected(supabase, businessId)) ? VISIT_BRIEFING : "";
}

/** The section an employee's agent should carry: its documents, what it can send on WhatsApp, what to find out, and visits. */
async function wantedSection(
  supabase: AdminClient,
  employee: Pick<Employee, "id" | "business_id">,
  options?: SectionOptions
): Promise<{ docs: KnowledgeDoc[]; section: KnowledgeSection | null }> {
  const opts = options ?? (await liveOptions(supabase, employee.id));
  const [docs, briefing, capture, visits] = await Promise.all([
    loadKnowledgeDocs(supabase, employee),
    loadWhatsAppBriefing(supabase, employee, opts.whatsappDuringCall, opts.whatsappTool),
    loadCaptureBriefing(supabase, employee.id),
    loadVisitBriefing(supabase, employee.business_id, opts.calendarVisits),
  ]);
  const closing = [capture, visits].filter(Boolean).join("\n\n");
  return { docs, section: buildKnowledgeSection(docs, new Date(), undefined, briefing, opts.lookupTool ?? knowledgeToolId() !== null, closing) };
}

/**
 * The knowledge section an employee's agent should carry now, or null when it has nothing to
 * carry. A Studio publish puts it below the compiled prompt; the sync keeps it current after.
 */
export async function currentKnowledgeSection(
  supabase: AdminClient,
  employee: Pick<Employee, "id" | "business_id">,
  options?: SectionOptions
): Promise<string | null> {
  return (await currentKnowledge(supabase, employee, options)).text;
}

/** The section, and whether the agent needs the lookup tool for documents that didn't fit. */
export async function currentKnowledge(
  supabase: AdminClient,
  employee: Pick<Employee, "id" | "business_id">,
  options?: SectionOptions
): Promise<{ text: string | null; lookup: boolean }> {
  const { section } = await wantedSection(supabase, employee, options);
  return { text: section ? steadySection(employee.id, section.text) : null, lookup: section?.usage.lookup === true };
}

// Our engine builds an agent's section for every call. Stamped with the moment of the call, the
// same knowledge read differently each time, so the model provider couldn't reuse it from one call
// to the next. Its time line instead says when this knowledge was first built on this server: the
// same until the knowledge changes, as a synced agent's time line is.
const firstBuilt = new TtlCache<string>(1_000, 24 * 60 * 60_000);

function steadySection(employeeId: string, text: string): string {
  const { syncedAt, body } = parseKnowledgeSection(text);
  if (!syncedAt) return text;
  const key = `${employeeId}:${createHash("sha256").update(body).digest("base64url")}`;
  const first = firstBuilt.get(key);
  if (first) return withSyncedAt(text, first);
  firstBuilt.set(key, syncedAt);
  return text;
}

function sameKnowledge(current: string | null, wanted: string | null): boolean {
  if (!current || !wanted) return current === wanted;
  return parseKnowledgeSection(current).body === parseKnowledgeSection(wanted).body;
}

function synced(agentId: string, section: string | null, usage: KnowledgeUsage | null): AgentKnowledgeStatus {
  return { state: "synced", agentId, syncedAt: section ? parseKnowledgeSection(section).syncedAt : null, chars: section?.length ?? 0, usage };
}

async function syncAgent(supabase: AdminClient, employee: Employee, agentId: string): Promise<AgentKnowledgeStatus> {
  let usage: KnowledgeUsage | null = null;
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const { docs, section: wanted } = await wantedSection(supabase, employee);
      usage = wanted?.usage ?? null;
      const agent = await readAgent(agentId);
      const current = knowledgeSectionOf(agent.instructions);
      // Already current: leave the agent alone rather than save a new version of it.
      if (sameKnowledge(current, wanted?.text ?? null)) return synced(agentId, current, usage);

      await writeInstructions(agentId, mergeKnowledgeSection(agent.instructions, wanted?.text ?? null));
      if (sameDocs(await loadKnowledgeDocs(supabase, employee), docs)) return synced(agentId, wanted?.text ?? null, usage);
    }
    return { state: "failed", agentId, reason: "the documents kept changing while they were being synced", usage };
  } catch (err) {
    return { state: "failed", agentId, reason: (err as Error).message, usage };
  }
}

function sameDocs(a: KnowledgeDoc[], b: KnowledgeDoc[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The employee and its agent, or the status to show instead when there is no agent to sync:
 * none linked, or this server is not the live site. Studio agents sync too: their compiled
 * prompt sits above the knowledge marker, and the sync only ever replaces what is below it.
 */
async function employeeToSync(
  supabase: AdminClient,
  employeeId: string
): Promise<{ employee: Employee; agentId: string } | AgentKnowledgeStatus> {
  const { data: employee } = await supabase
    .from("ai_employees")
    .select("id, business_id, cartesia_agent_id")
    .eq("id", employeeId)
    .maybeSingle();
  if (!employee) return { state: "not_linked", usage: null };

  const agentId = employee.cartesia_agent_id;
  if (agentId && agentSyncEnabled()) return { employee, agentId };
  const usage = (await wantedSection(supabase, employee).catch(() => null))?.section?.usage ?? null;
  return agentId ? { state: "live_only", usage } : { state: "not_linked", usage };
}

/**
 * Writes an AI employee's current documents, and what it can send on WhatsApp, into its linked
 * Cartesia agent's instructions, below the knowledge marker, so inbound and outbound calls both
 * know them. Leaves the agent untouched when it is already current.
 */
export async function syncAgentKnowledge(supabase: AdminClient, employeeId: string): Promise<AgentKnowledgeStatus> {
  const target = await employeeToSync(supabase, employeeId);
  if ("state" in target) return target;
  return oneAtATime(target.agentId, async () => {
    try {
      // A Studio publish writes the same prompt and tools, possibly from another server.
      return await withAgentLease(supabase, target.agentId, async () => {
        // The tools first, so instructions that name one never reach an agent without it for long.
        await syncTools(supabase, target.employee, target.agentId);
        return syncAgent(supabase, target.employee, target.agentId);
      });
    } catch (err) {
      return { state: "failed", agentId: target.agentId, reason: (err as Error).message, usage: null };
    }
  });
}

/**
 * The platform's tools on the agent: send_whatsapp while its business sends during calls and the
 * agent's published switch lets it, and business_knowledge while its documents don't all fit in
 * the prompt; each off otherwise. A tool whose setting can't be read stays as it is. Apart from
 * the knowledge, so a failure here never stops the documents syncing.
 */
async function syncTools(supabase: AdminClient, employee: Employee, agentId: string) {
  const whatsapp = whatsAppToolId();
  const knowledge = knowledgeToolId();
  if (!whatsapp && !knowledge) return;
  try {
    const [wantWhatsApp, wantLookup] = await Promise.all([
      whatsapp
        ? publishedActions(supabase, employee.id)
            .then((actions) => wantsWhatsAppTool(supabase, employee, whatsappDuringCallOn(actions)))
            .catch(() => null)
        : null,
      knowledge ? currentKnowledge(supabase, employee).then((k) => k.lookup, () => null) : null,
    ]);
    const current = toolIds((await cartesiaAgent(agentId))?.config?.tools);
    if (!current) throw new Error("Cartesia sent the agent without its list of tools, so it was left as it is");
    // config.tools is replaced whole, so the list keeps the agent's other tools.
    let tools = current;
    const changes: string[] = [];
    const wanted: [string | null, boolean | null, string][] = [
      [whatsapp, wantWhatsApp, "WhatsApp during calls"],
      [knowledge, wantLookup, "Document lookup"],
    ];
    for (const [id, on, what] of wanted) {
      if (!id || on === null || tools.includes(id) === on) continue;
      tools = on ? [...tools, id] : tools.filter((t) => t !== id);
      changes.push(`${what} ${on ? "on" : "off"}`);
    }
    if (!changes.length) return;
    await cartesiaAgent(agentId, { config: { tools }, version_description: changes.join(", ") });
  } catch (err) {
    console.error(`[Agent tools] ${agentId}: ${(err as Error).message}`);
  }
}

/**
 * Whether the linked agent carries the current documents, read from the agent without
 * changing it. A sync that failed or was missed shows as out of date, for the owner to sync now.
 */
export async function readAgentKnowledge(supabase: AdminClient, employeeId: string): Promise<AgentKnowledgeStatus> {
  const target = await employeeToSync(supabase, employeeId);
  if ("state" in target) return target;
  const { employee, agentId } = target;
  let usage: KnowledgeUsage | null = null;
  try {
    const { section: wanted } = await wantedSection(supabase, employee);
    usage = wanted?.usage ?? null;
    const current = knowledgeSectionOf((await readAgent(agentId)).instructions);
    return sameKnowledge(current, wanted?.text ?? null) ? synced(agentId, current, usage) : { state: "out_of_date", agentId, usage };
  } catch (err) {
    return { state: "failed", agentId, reason: (err as Error).message, usage };
  }
}

/** Syncs every linked agent of a business, after one of its documents or its WhatsApp setup changed. */
export async function syncBusinessAgents(supabase: AdminClient, businessId: string): Promise<void> {
  const { data: employees } = await supabase
    .from("ai_employees")
    .select("id")
    .eq("business_id", businessId)
    .not("cartesia_agent_id", "is", null);
  for (const employee of employees ?? []) {
    const result = await syncAgentKnowledge(supabase, employee.id);
    if (result.state === "failed") console.error(`[Agent knowledge] ${result.agentId}: ${result.reason}`);
  }
}

/** Takes the platform's knowledge off an agent that no longer serves a client, leaving its script as it was. */
export async function clearAgentKnowledge(supabase: AdminClient, agentId: string): Promise<void> {
  if (!agentSyncEnabled()) return;
  try {
    await oneAtATime(agentId, () =>
      withAgentLease(supabase, agentId, async () => {
        const agent = await readAgent(agentId);
        if (knowledgeSectionOf(agent.instructions) === null) return;
        await writeInstructions(agentId, mergeKnowledgeSection(agent.instructions, null));
      })
    );
  } catch (err) {
    console.error(`[Agent knowledge] could not clear ${agentId}: ${(err as Error).message}`);
  }
}

export type KnowledgeUse = { variables: Set<string>; captureSynced: boolean; voiceId: string | null };

/**
 * Which knowledge variables an agent's instructions or greeting use, whether its synced section
 * already says what to find out on the call, and the voice it speaks in (what the call is priced
 * by). Works on any agent's text, so our own engine (src/lib/engine) reads it the same way.
 */
export function knowledgeUseOf(agent: { instructions: string; initialMessage: string; voiceId: string | null }): KnowledgeUse {
  const text = `${agent.instructions}\n${agent.initialMessage}`;
  return {
    variables: new Set(KNOWLEDGE_VARIABLES.filter((name) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(text))),
    captureSynced: knowledgeSectionOf(agent.instructions)?.includes(CAPTURE_HEADING) === true,
    voiceId: agent.voiceId,
  };
}

/** knowledgeUseOf for a Cartesia agent, or null when Cartesia can't be asked. */
export async function agentKnowledgeUse(agentId: string): Promise<KnowledgeUse | null> {
  try {
    return knowledgeUseOf(await readAgent(agentId));
  } catch (err) {
    console.warn(`[Agent knowledge] could not read ${agentId}, so the call sends the knowledge variables: ${(err as Error).message}`);
    return null;
  }
}
