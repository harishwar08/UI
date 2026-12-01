/**
 * An agent's call quality (Phase 9.4): what the owner says a good call does, saved without a
 * publish since it is only read after calls, and how the agent's calls measured up this week
 * against last. Before the phase 41 migration there is nowhere to keep either, and every reader
 * here says so instead of failing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { agentsCalls } from "@/lib/studio/agent-calls";
import { readCallQuality, sanitizeQualityCriteria } from "@/lib/voice/call-quality";

type AdminClient = SupabaseClient<Database>;

// The column phase 41 adds isn't there yet.
function beforePhase41(error: { code?: string } | null): boolean {
  return error?.code === "42703" || error?.code === "PGRST204";
}

/** The agent's criteria; null before the phase 41 migration. Throws when they can't be read otherwise. */
export async function loadQualityCriteria(supabase: AdminClient, employeeId: string): Promise<string[] | null> {
  const { data, error } = await supabase.from("ai_employees").select("quality_criteria").eq("id", employeeId).maybeSingle();
  if (beforePhase41(error)) return null;
  if (error) throw new Error(`Couldn't read what a good call does: ${error.message}`);
  return sanitizeQualityCriteria(data?.quality_criteria);
}

export type QualitySave = { ok: true; quality: string[]; unchanged: boolean } | { ok: false; error: string; status: number };

const STALE = "These were changed somewhere else since you opened them. Reload to see the latest, then make your change again.";

/**
 * Saves the agent's criteria. `previous` is the list the owner started from: a save made over a
 * list changed since (in another tab, say) is refused rather than undo that change.
 */
export async function saveQualityCriteria(supabase: AdminClient, employeeId: string, body: { quality: unknown; previous: unknown }): Promise<QualitySave> {
  if (Array.isArray(body.quality) && body.quality.length > 6) return { ok: false, error: "Keep it to 6 at most.", status: 400 };
  const quality = sanitizeQualityCriteria(body.quality);
  if (!Array.isArray(body.previous)) return { ok: false, error: "This page is out of date. Reload it and make your change again.", status: 409 };
  const previous = sanitizeQualityCriteria(body.previous);

  const { data: row, error } = await supabase.from("ai_employees").select("quality_criteria, updated_at").eq("id", employeeId).maybeSingle();
  if (beforePhase41(error)) return { ok: false, error: "Marking calls isn't switched on yet.", status: 503 };
  if (error || !row) return { ok: false, error: `Couldn't save: ${error?.message ?? "the agent wasn't found"}`, status: 500 };
  const stored = sanitizeQualityCriteria(row.quality_criteria);
  if (JSON.stringify(stored) !== JSON.stringify(previous)) return { ok: false, error: STALE, status: 409 };
  if (JSON.stringify(stored) === JSON.stringify(quality)) return { ok: true, quality, unchanged: true };

  const { data: saved, error: saveError } = await supabase
    .from("ai_employees")
    .update({ quality_criteria: quality })
    .eq("id", employeeId)
    .eq("updated_at", row.updated_at)
    .select("id");
  if (saveError) return { ok: false, error: `Couldn't save: ${saveError.message}`, status: 500 };
  if (!saved?.length) return { ok: false, error: STALE, status: 409 };
  return { ok: true, quality, unchanged: false };
}

const WEEK_MS = 7 * 86_400_000;
const TREND_CALLS = 2_000;

export type WeekScore = { score: number | null; calls: number };
export type QualityTrend = {
  thisWeek: WeekScore;
  lastWeek: WeekScore;
  // This week's calls, per thing a good call does: how many did it, of those it applied to.
  marks: { text: string; met: number; of: number }[];
};

function week(scores: number[]): WeekScore {
  return { score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null, calls: scores.length };
}

/**
 * How the agent's marked calls went over the last 7 days and the 7 before: the average score of
 * each week's calls, and this week's marks one by one. Null before the phase 41 migration.
 */
export async function qualityTrend(supabase: AdminClient, businessId: string, employeeId: string, now = new Date()): Promise<QualityTrend | null> {
  const since = new Date(now.getTime() - 2 * WEEK_MS).toISOString();
  const { data, error } = await supabase
    .from("call_attempts")
    .select("lead_id, quality, created_at")
    .eq("business_id", businessId)
    .gte("created_at", since)
    .not("quality", "is", null)
    .order("created_at", { ascending: false })
    .limit(TREND_CALLS);
  if (beforePhase41(error)) return null;
  if (error) throw new Error(error.message);
  const calls = await agentsCalls(supabase, businessId, employeeId, data ?? []);

  const split = now.getTime() - WEEK_MS;
  const thisWeek: number[] = [];
  const lastWeek: number[] = [];
  const marks = new Map<string, { text: string; met: number; of: number }>();
  for (const call of calls) {
    const quality = readCallQuality(call.quality);
    if (!quality || quality.score === null) continue;
    const recent = Date.parse(call.created_at) >= split;
    (recent ? thisWeek : lastWeek).push(quality.score);
    if (!recent) continue;
    for (const mark of quality.marks) {
      if (mark.met === null) continue;
      const tally = marks.get(mark.text.toLowerCase()) ?? { text: mark.text, met: 0, of: 0 };
      tally.of++;
      if (mark.met) tally.met++;
      marks.set(mark.text.toLowerCase(), tally);
    }
  }
  return { thisWeek: week(thisWeek), lastWeek: week(lastWeek), marks: [...marks.values()] };
}
