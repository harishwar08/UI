/**
 * The daily drift watch (drift.ts): reads every published Studio agent from the voice provider
 * and records on its agent_configs row whether it still matches what the platform published.
 * Run by /api/studio/drift.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { liveDifferences, readDrift } from "@/lib/studio/drift";
import { CartesiaStudioError, cartesiaStudioProvider } from "@/lib/studio/providers/cartesia";
import type { CompiledAgentConfig, StudioProvider } from "@/lib/studio/providers/types";
import { prepareAgent } from "@/lib/studio/publish";
import { liveVersion } from "@/lib/studio/versions";

type AdminClient = SupabaseClient<Database>;

// Agents read at once; each read is one provider call.
const BATCH = 8;

/** The compiled config callers should be hearing: the live version's snapshot, or the published config compiled again. */
async function expectedConfig(
  supabase: AdminClient,
  row: { ai_employee_id: string; published: Json | null; published_hash: string | null }
): Promise<CompiledAgentConfig | null> {
  const version = await liveVersion(supabase, row.ai_employee_id);
  if (version && version.snapshot.hash === row.published_hash) return version.snapshot.compiled;
  // Published before versions were kept: its training may have changed since, which only adds
  // to the script, so the comparison still finds a replaced script or opening line.
  const prepared = await prepareAgent(supabase, row.ai_employee_id, row.published);
  return "error" in prepared || prepared.compiled.errors.length ? null : prepared.compiled.config;
}

export type DriftReport = {
  checked: number;
  drifted: { employeeId: string; agentId: string; what: string[] }[];
  failed: { employeeId: string; error: string }[];
};

/** Reads every published Studio agent from the provider and records what differs. */
export async function runDriftWatch(
  supabase: AdminClient,
  provider: StudioProvider = cartesiaStudioProvider(supabase),
  now = new Date()
): Promise<DriftReport | { error: string }> {
  const { data: rows, error } = await supabase
    .from("agent_configs")
    .select("ai_employee_id, provider_agent_id, published, published_hash, drift")
    .eq("owned_by_platform", true)
    .gt("published_revision", 0)
    .not("provider_agent_id", "is", null);
  if (error) return { error: error.code === "42703" ? "The phase 38 migration isn't applied yet." : error.message };

  const report: DriftReport = { checked: 0, drifted: [], failed: [] };
  const check = async (row: NonNullable<typeof rows>[number]) => {
    const employeeId = row.ai_employee_id;
    const agentId = row.provider_agent_id!;
    try {
      const expected = await expectedConfig(supabase, row);
      if (!expected) throw new Error("its published version doesn't compile");
      const what = liveDifferences((await provider.getAgent(agentId)).config, expected);
      const before = readDrift(row.drift);
      const drift = what.length ? { found_at: before?.foundAt ?? now.toISOString(), what } : null;
      const { error: saveError } = await supabase.from("agent_configs").update({ drift, drift_checked_at: now.toISOString() }).eq("ai_employee_id", employeeId);
      if (saveError) throw new Error(`couldn't record it: ${saveError.message}`);
      report.checked++;
      if (what.length) report.drifted.push({ employeeId, agentId, what });
    } catch (err) {
      const message = err instanceof CartesiaStudioError && err.status === 404 ? "the agent is gone from Cartesia" : (err as Error).message;
      report.failed.push({ employeeId, error: message });
    }
  };
  const list = rows ?? [];
  for (let i = 0; i < list.length; i += BATCH) await Promise.all(list.slice(i, i + BATCH).map(check));

  for (const d of report.drifted) console.warn(`[Studio drift] ${d.agentId} (employee ${d.employeeId}) differs from its published version: ${d.what.join(", ")}`);
  for (const f of report.failed) console.error(`[Studio drift] couldn't check employee ${f.employeeId}: ${f.error}`);
  return report;
}
