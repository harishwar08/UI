/**
 * The facts and rules an owner teaches an agent, as the Training tab and the teach review list
 * see them, and the caps that keep the prompt quick. Client-safe: the browser checks the caps
 * as the owner edits, and the server checks them again before saving (training.ts).
 */

import type { TrainingItem } from "@/lib/database.types";

export type TrainingKind = TrainingItem["kind"];
export type TrainingSource = TrainingItem["source"];

export const TRAINING_LIMITS = {
  rules: 30,
  // Core facts are always in the prompt and are capped by length instead.
  facts: 40,
  coreFactChars: 6_000,
  content: 1_000,
  category: 40,
  // What one teach can propose, and how much it reads.
  proposals: 20,
  teachText: 8_000,
} as const;

/** One saved item. `shared` items apply to every agent of the business. */
export type TrainingEntry = {
  id: string;
  kind: TrainingKind;
  category: string;
  content: string;
  isCore: boolean;
  source: TrainingSource;
  shared: boolean;
  archived: boolean;
  position: number;
  updatedAt: string;
};

/** One item the teach step proposes, before the owner saves it. */
export type TrainingProposal = {
  kind: TrainingKind;
  category: string;
  text: string;
  isCore: boolean;
  // The saved item it repeats or contradicts, when the teach step found one.
  sameAs: string | null;
  conflictsWith: string | null;
};

export const SOURCE_LABELS: Record<TrainingSource, string> = {
  typed: "Typed",
  voice: "Spoken",
  photo: "Photo",
  call: "From a call",
  document: "Document",
};

/** A part only the owner knows, which a suggestion from a call leaves in square brackets for them to fill in. */
export const BLANK = /\[[^\]]*\]/;

/** "Pricing", "site visits": a lowercase word or two, or "general". */
export function cleanCategory(value: unknown): string {
  const text = typeof value === "string" ? value.toLowerCase().replace(/[^a-z0-9 &/-]+/g, " ").replace(/\s+/g, " ").trim() : "";
  return text.slice(0, TRAINING_LIMITS.category).trim() || "general";
}

/** One line of text, at most the length the database takes. */
export function cleanContent(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, TRAINING_LIMITS.content) : "";
}

type Counted = { kind: TrainingKind; isCore: boolean; content: string };

export type TrainingCounts = { rules: number; facts: number; coreFactChars: number };

/** What counts towards the caps: rules, facts that aren't core, and the length of core facts. */
export function countTraining(items: Counted[]): TrainingCounts {
  const counts = { rules: 0, facts: 0, coreFactChars: 0 };
  for (const item of items) {
    if (item.kind === "rule") counts.rules++;
    else if (item.isCore) counts.coreFactChars += item.content.length;
    else counts.facts++;
  }
  return counts;
}

/** What is over a cap, in words for the owner; empty when everything fits. */
export function overCaps(counts: TrainingCounts): string[] {
  const over: string[] = [];
  if (counts.rules > TRAINING_LIMITS.rules) {
    over.push(`That makes ${counts.rules} rules; an agent takes ${TRAINING_LIMITS.rules}. Combine rules that say similar things, or remove some.`);
  }
  if (counts.facts > TRAINING_LIMITS.facts) {
    over.push(`That makes ${counts.facts} facts; an agent takes ${TRAINING_LIMITS.facts}. Move the rest to a document in the Knowledge base, where the agent looks them up.`);
  }
  if (counts.coreFactChars > TRAINING_LIMITS.coreFactChars) {
    over.push(
      `The core facts come to ${counts.coreFactChars.toLocaleString("en-IN")} characters; the most is ${TRAINING_LIMITS.coreFactChars.toLocaleString("en-IN")}. Unmark some as core, or move them to a document.`
    );
  }
  return over;
}

/**
 * What a change breaks: the caps a count went up and past. Editing what is already over a cap
 * stays allowed, so an owner is never stuck with items they can't change.
 */
export function capsBroken(before: TrainingCounts, after: TrainingCounts): string[] {
  return overCaps({
    rules: after.rules > before.rules ? after.rules : 0,
    facts: after.facts > before.facts ? after.facts : 0,
    coreFactChars: after.coreFactChars > before.coreFactChars ? after.coreFactChars : 0,
  });
}
