/**
 * What talk costs for an agent, a call or a whole business, now that the price follows the voice
 * (plans.ts VOICE_TIERS, voices.ts voiceTier). A call keeps the voice it started with and its rate
 * (phase 47), so changing the voice or the prices later never re-prices it; rows without one are
 * priced from their agent's voice when charged. Server only: reads with the service role.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { rateLabel, tierNameAtRate } from "@/lib/billing/plans";
import type { Database } from "@/lib/database.types";
import { DEFAULT_VOICE_ID } from "@/lib/studio/agent-config";
import { knowClonedVoices } from "@/lib/studio/cloned-voices";
import { voiceRatePaise } from "@/lib/studio/voices";

type AdminClient = SupabaseClient<Database>;

/** What a minute in this voice costs, Repeat Free's cloned voices (Natural Pro) included. */
export async function voiceRate(supabase: AdminClient, voiceId: string | null | undefined): Promise<number> {
  await knowClonedVoices(supabase);
  return voiceRatePaise(voiceId);
}

/**
 * The voice an agent config names, or null. Read as stored rather than through the sanitizer, which
 * fills a missing voice with the default one, a Natural Pro voice: a voice we can't tell is charged
 * as Natural, never the dearer price.
 */
export function configVoiceId(config: unknown): string | null {
  const voice = (config as { voice?: { voiceId?: unknown } } | null)?.voice;
  return typeof voice?.voiceId === "string" && voice.voiceId ? voice.voiceId : null;
}

/** The voice of an agent's live config ("published") or of the editor's draft, which test calls use. */
export async function agentVoiceId(supabase: AdminClient, employeeId: string, which: "published" | "draft"): Promise<string | null> {
  const { data } = await supabase.from("agent_configs").select("draft, published").eq("ai_employee_id", employeeId).maybeSingle();
  return data ? configVoiceId(data[which]) : null;
}

/** What a minute with this agent costs, from its live voice, or its draft's for test calls. */
export async function agentRatePaise(supabase: AdminClient, employeeId: string, which: "published" | "draft"): Promise<number> {
  return voiceRate(supabase, await agentVoiceId(supabase, employeeId, which));
}

/**
 * The cheapest and the dearest rate among the business's live agents, for what the dashboard says
 * about the whole account: minutes left are counted at `high`, so they're never more than the
 * owner gets, and the account is out of credit below `low`, when no agent can call. Before any
 * agent is live, a new agent's voice sets both.
 */
export async function businessRates(supabase: AdminClient, businessId: string): Promise<{ low: number; high: number }> {
  const { data } = await supabase.from("agent_configs").select("published").eq("business_id", businessId).not("published", "is", null);
  await knowClonedVoices(supabase);
  const rates = (data ?? []).map((row) => voiceRatePaise(configVoiceId(row.published)));
  if (!rates.length) rates.push(voiceRatePaise(DEFAULT_VOICE_ID));
  return { low: Math.min(...rates), high: Math.max(...rates) };
}

/**
 * The dearer voice's tier ("Natural Pro") when the balance pays for a minute in the cheaper live
 * voice but not in it: its agents have stopped calling while the rest go on. Null otherwise. Calls
 * only stop like this once billing is enforced.
 */
export function stoppedVoice(balancePaise: number, { low, high }: { low: number; high: number }): string | null {
  return balancePaise >= low && balancePaise < high ? (tierNameAtRate(high) ?? rateLabel(high)) : null;
}

/**
 * Keeps the voice a call or phone test call started with, and its rate, on its row. Written apart
 * from the insert so a database without phase 47's columns fails only this write, not the call's
 * row; that call is then priced from its agent's voice when it's charged.
 */
export async function keepCallVoice(
  supabase: AdminClient,
  row: { table: "call_attempts"; id: string } | { table: "studio_test_calls"; id: string },
  voiceId: string | null
): Promise<void> {
  const values = { voice_id: voiceId, rate_per_minute_paise: await voiceRate(supabase, voiceId) };
  const { error } =
    row.table === "call_attempts"
      ? await supabase.from("call_attempts").update(values).eq("id", row.id)
      : await supabase.from("studio_test_calls").update(values).eq("id", row.id);
  if (error) console.warn(`[billing] couldn't keep the voice of ${row.table} ${row.id}: ${error.message}`);
}
