/**
 * Questions callers asked that the agent couldn't answer, counted across calls. Pure, so the
 * Studio and the dashboards group them the same way.
 */

export type KnowledgeGap = {
  question: string;
  count: number;
  lastAskedAt: string;
};

/**
 * Groups near-identical questions by a normalised key so "what is the price?" and "What's the
 * price" count as one gap rather than two. Letters of any script count, so Telugu questions do too.
 */
export function groupKnowledgeGaps(rows: Array<{ unanswered_questions: string[] | null; created_at: string }>): KnowledgeGap[] {
  const grouped = new Map<string, KnowledgeGap>();
  for (const row of rows) {
    for (const question of row.unanswered_questions ?? []) {
      const key = question.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
      if (!key) continue;
      const existing = grouped.get(key);
      if (existing) {
        existing.count += 1;
        if (row.created_at > existing.lastAskedAt) existing.lastAskedAt = row.created_at;
      } else {
        grouped.set(key, { question, count: 1, lastAskedAt: row.created_at });
      }
    }
  }
  return [...grouped.values()].sort((a, b) => b.count - a.count || b.lastAskedAt.localeCompare(a.lastAskedAt));
}
