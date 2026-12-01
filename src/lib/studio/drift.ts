/**
 * The drift watch: whether each published Studio agent still runs what the platform last
 * published. Owners never edit agents at the voice provider, so a difference means someone
 * changed it in the provider's own console. The watch records what differs and the agent's page
 * says so; publishing again puts the platform's version back and clears it. Only what callers
 * hear is compared. The knowledge section and tools are left out, because the knowledge sync
 * rewrites them between publishes. drift-watch.ts runs the daily check.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { mergeKnowledgeSection } from "@/lib/cartesia/knowledge-section";
import type { Database, Json } from "@/lib/database.types";
import type { CompiledAgentConfig } from "@/lib/studio/providers/types";

type AdminClient = SupabaseClient<Database>;

export type Drift = { foundAt: string; what: string[] };

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const script = (text: unknown) => mergeKnowledgeSection(typeof text === "string" ? text.replace(/\r\n?/g, "\n") : "", null).trim();
const opening = (text: unknown) => (typeof text === "string" ? text.trim() : "");

/**
 * What a live agent's config says differently from `published`, in words for the owner. A field
 * the provider didn't send isn't compared, so a partial read never looks like a change.
 */
export function liveDifferences(live: Record<string, unknown>, published: CompiledAgentConfig): string[] {
  const what: string[] = [];
  if ("instructions" in live && script(live.instructions) !== script(published.instructions)) what.push("script");
  if ("initial_message" in live && opening(live.initial_message) !== opening(published.initial_message)) what.push("opening line");
  const voice = obj(obj(live.audio).output).voice_id;
  if (typeof voice === "string" && voice !== published.audio.output.voice_id) what.push("voice");
  const language = obj(live.language).primary;
  if (typeof language === "string" && language !== published.language.primary) what.push("language");
  return what;
}

export function readDrift(value: Json | null | undefined): Drift | null {
  const v = obj(value);
  const what = Array.isArray(v.what) ? v.what.filter((w): w is string => typeof w === "string") : [];
  return typeof v.found_at === "string" && what.length ? { foundAt: v.found_at, what } : null;
}

/** After a publish: the live agent is the platform's version again. Before phase 38 there is nothing to clear. */
export async function clearDrift(supabase: AdminClient, employeeId: string): Promise<void> {
  await supabase.from("agent_configs").update({ drift: null }).eq("ai_employee_id", employeeId).not("drift", "is", null);
}
