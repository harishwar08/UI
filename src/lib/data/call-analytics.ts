import { groupKnowledgeGaps, type KnowledgeGap } from "@/lib/data/knowledge-gaps";
import type { CallAttempt, CallOutcomeLabel } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

export type { KnowledgeGap };

export type CallStats = {
  total: number;
  connected: number;
  connectRate: number;
  avgDurationSeconds: number;
  visitRequests: number;
  outcomes: Array<{ label: CallOutcomeLabel; count: number }>;
  topTopics: Array<{ topic: string; count: number }>;
};

async function fetchAttempts(businessId: string): Promise<CallAttempt[]> {
  const supabase = await createClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("call_attempts")
    .select("*")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(500);

  return (data as CallAttempt[] | null) ?? [];
}

function countInto(map: Map<string, number>, values: string[]) {
  for (const value of values) {
    map.set(value, (map.get(value) ?? 0) + 1);
  }
}

export async function getCallStats(businessId: string): Promise<CallStats> {
  return summarizeAttempts(await fetchAttempts(businessId));
}

/** Pure, so pages can summarise any filtered slice of calls they already loaded. */
export function summarizeAttempts(attempts: CallAttempt[]): CallStats {
  const connectedCalls = attempts.filter((a) => a.status === "connected");
  const withDuration = connectedCalls.filter((a) => typeof a.duration === "number");
  const totalDuration = withDuration.reduce((sum, a) => sum + (a.duration ?? 0), 0);

  const outcomeCounts = new Map<string, number>();
  const topicCounts = new Map<string, number>();

  for (const attempt of attempts) {
    if (attempt.outcome) countInto(outcomeCounts, [attempt.outcome]);
    countInto(topicCounts, attempt.topics ?? []);
  }

  return {
    total: attempts.length,
    connected: connectedCalls.length,
    connectRate: attempts.length ? connectedCalls.length / attempts.length : 0,
    avgDurationSeconds: withDuration.length
      ? Math.round(totalDuration / withDuration.length)
      : 0,
    visitRequests: attempts.filter((a) => a.visit_requested).length,
    outcomes: [...outcomeCounts.entries()]
      .map(([label, count]) => ({ label: label as CallOutcomeLabel, count }))
      .sort((a, b) => b.count - a.count),
    topTopics: [...topicCounts.entries()]
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
  };
}

/** Questions the business's callers asked that went unanswered, grouped (knowledge-gaps.ts). */
export async function getKnowledgeGaps(businessId: string): Promise<KnowledgeGap[]> {
  return groupKnowledgeGaps(await fetchAttempts(businessId));
}

export async function getKnowledgeGapsAcrossBusinesses(): Promise<KnowledgeGap[]> {
  const supabase = await createClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("call_attempts")
    .select("unanswered_questions, created_at")
    .order("created_at", { ascending: false })
    .limit(500);

  return groupKnowledgeGaps((data as Array<Pick<CallAttempt, "unanswered_questions" | "created_at">> | null) ?? []);
}
