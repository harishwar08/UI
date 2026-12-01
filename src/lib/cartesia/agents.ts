import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { normalizeQuestion, TtlCache } from "@/lib/rag/ttl-cache";
import { SupabaseVectorStore } from "@/lib/rag/vector-store";

type AdminClient = SupabaseClient<Database>;

export type AgentOwner = { employeeId: string; employeeName: string; businessId: string };

/**
 * The business a Cartesia agent belongs to, through the AI employee it is linked to. Null for
 * an agent no employee is linked to.
 */
export async function findAgentOwner(supabase: AdminClient, agentId: string | undefined): Promise<AgentOwner | null> {
  if (!agentId) return null;
  const { data } = await supabase
    .from("ai_employees")
    .select("id, name, business_id")
    .eq("cartesia_agent_id", agentId)
    .maybeSingle();
  return data ? { employeeId: data.id, employeeName: data.name, businessId: data.business_id } : null;
}

// Cartesia hands a tool at most 4,096 bytes and cuts the rest. Telugu is about three bytes a
// character, so the reply is measured in bytes, with room left for the closing line.
const REPLY_BYTES = 3800;
const OVERVIEW_QUESTION = "business overview, products, projects, prices and offers";

// The engine gives up on a lookup after 8 s and Cartesia's tool after 10 s; past this the agent
// hears that nothing could be looked up, rather than nothing at all.
const LOOKUP_BUDGET_MS = 4_000;
const NOT_LOOKED_UP = "The knowledge base couldn't be searched just now. Say you will check and have the team call back. Never guess prices.";

// Callers ask the same few things, so an answer is kept a while. It is keyed by the agent's
// passages as they stand (passagesStamp), so an upload, edit or delete is heard on the next
// lookup, on every server instance, without waiting for the cache to expire.
const answers = new TtlCache<string>(300, 10 * 60_000);

/**
 * What the agent hears back when it asks about the business mid-call: the knowledge-base
 * passages closest to the caller's question, in plain text for the model to read. Answers
 * within LOOKUP_BUDGET_MS, with what it found or a line saying it couldn't look.
 */
export async function answerFromKnowledge(
  supabase: AdminClient,
  owner: AgentOwner,
  question: string
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[Knowledge] the lookup for ${owner.employeeId} took over ${LOOKUP_BUDGET_MS} ms, so the agent was told it couldn't look`);
      resolve(NOT_LOOKED_UP);
    }, LOOKUP_BUDGET_MS);
  });
  try {
    return await Promise.race([lookUp(supabase, owner, question.trim() || OVERVIEW_QUESTION), late]);
  } finally {
    clearTimeout(timer);
  }
}

async function lookUp(supabase: AdminClient, owner: AgentOwner, question: string): Promise<string> {
  const [{ data: business }, stamp] = await Promise.all([
    supabase.from("businesses").select("name, industry").eq("id", owner.businessId).maybeSingle(),
    passagesStamp(supabase, owner.employeeId),
  ]);
  const key = stamp ? `${owner.employeeId}|${stamp}|${normalizeQuestion(question)}` : null;
  const cached = key ? answers.get(key) : undefined;
  if (cached) return cached;

  // The route's own client: a new one for every lookup would set up its connection again.
  const { results, degraded } = await new SupabaseVectorStore(supabase).search(question, 6, {
    aiEmployeeId: owner.employeeId,
    businessId: owner.businessId,
    threshold: 0.1,
  });

  const header = `Business: ${business?.name ?? "this business"}${business?.industry ? ` (${business.industry})` : ""}.`;
  const closing = results.length
    ? "Answer only from these facts. If the answer is not here, say you will check and have the team call back. Never guess prices."
    : "The knowledge base has nothing on this. Say you will check and have the team call back. Never guess prices.";

  let reply = `${header}\nFacts from the knowledge base:`;
  results.forEach((result, index) => {
    const line = `\n${index + 1}. ${result.content.replace(/\s+/g, " ").trim()}`;
    if (Buffer.byteLength(reply + line + closing, "utf8") < REPLY_BYTES) reply += line;
  });
  reply = `${reply}\n\n${closing}`;
  // A keyword-only answer, given while the embedding model was slow or down, isn't kept.
  if (key && !degraded) answers.set(key, reply);
  return reply;
}

/**
 * A stamp that changes whenever the employee's passages do: how many there are and when the
 * newest was made. Uploads and edits make new passages; deletes lower the count. Null when it
 * can't be read, and the answer then isn't cached.
 */
async function passagesStamp(supabase: AdminClient, employeeId: string): Promise<string | null> {
  const { data, count, error } = await supabase
    .from("knowledge_chunks")
    .select("created_at", { count: "exact" })
    .eq("ai_employee_id", employeeId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error || count === null) return null;
  return `${count}:${data?.[0]?.created_at ?? ""}`;
}
