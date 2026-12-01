/**
 * What a good call does, and how each call measured up (Phase 9.4). The owner lists a few things,
 * such as "Asked the customer's budget"; the after-call analysis marks the call against each
 * (summarize-call.ts), and the call keeps the wording it was marked against, so changing the list
 * never relabels old calls. Client-safe: the Outcomes tab and the call card use it too.
 */

export const QUALITY_LIMITS = { criteria: 6, text: 120, note: 160 } as const;

// Ready-made ones for a sales caller, in the owner's words.
export const SUGGESTED_CRITERIA = [
  "Asked what the customer is looking for",
  "Asked the customer's budget",
  "Offered a site visit or a meeting",
  "Agreed a clear next step",
  "Answered the customer's questions",
  "Stayed polite and patient",
];

/** The owner's list made safe: short lines, no repeats, at most six. */
export function sanitizeQualityCriteria(raw: unknown): string[] {
  const seen = new Set<string>();
  const criteria: string[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const text = typeof item === "string" ? item.replace(/\s+/g, " ").trim().slice(0, QUALITY_LIMITS.text).trim() : "";
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    criteria.push(text);
    if (criteria.length === QUALITY_LIMITS.criteria) break;
  }
  return criteria;
}

/** One thing a good call does, and whether this call did it: null when the call never gave it the chance. */
export type QualityMark = { text: string; met: boolean | null; note: string };
/** `score`: the share of the marks that applied which were met, 0 to 100; null when none applied. */
export type CallQuality = { marks: QualityMark[]; score: number | null };

export function qualityScore(marks: QualityMark[]): number | null {
  const applied = marks.filter((m) => m.met !== null);
  return applied.length ? Math.round((100 * applied.filter((m) => m.met).length) / applied.length) : null;
}

/** The analysis prompt's question about the criteria; "" when the agent has none. */
export function qualityInstructions(criteria: string[]): string {
  if (!criteria.length) return "";
  return `
- "quality": how the AGENT did against what the business wants from every
  call. An array with one object for each numbered item below:
    "n": the item's number.
    "met": true if the agent clearly did it; false if it had the chance and
      didn't; null if the call never gave it the chance (the customer hung up
      early, or it didn't apply to this call).
    "note": a few words on why, e.g. "Asked 'what is your budget?'".
${criteria.map((c, i) => `    ${i + 1}. ${c}`).join("\n")}`;
}

function yesNo(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "yes") return true;
  if (value === "false" || value === "no") return false;
  return null;
}

/** The model's marks for the criteria, in the criteria's order; null when there are no criteria to mark. */
export function readQuality(criteria: string[], raw: unknown): CallQuality | null {
  if (!criteria.length) return null;
  const answers = Array.isArray(raw) ? raw.filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === "object") : [];
  const marks = criteria.map((text, i) => {
    const answer = answers.find((a) => a.n === i + 1) ?? (answers.some((a) => "n" in a) ? undefined : answers[i]);
    const note = typeof answer?.note === "string" ? answer.note.replace(/\s+/g, " ").trim().slice(0, QUALITY_LIMITS.note) : "";
    return { text, met: yesNo(answer?.met), note };
  });
  return { marks, score: qualityScore(marks) };
}

/** A call's stored marks made safe to show, or null when it has none. */
export function readCallQuality(raw: unknown): CallQuality | null {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!value || !Array.isArray(value.marks)) return null;
  const marks = value.marks
    .filter((m): m is Record<string, unknown> => Boolean(m) && typeof m === "object" && typeof (m as Record<string, unknown>).text === "string")
    .slice(0, QUALITY_LIMITS.criteria)
    .map((m) => ({ text: String(m.text).slice(0, QUALITY_LIMITS.text), met: typeof m.met === "boolean" ? m.met : null, note: typeof m.note === "string" ? m.note.slice(0, QUALITY_LIMITS.note) : "" }));
  return marks.length ? { marks, score: qualityScore(marks) } : null;
}
