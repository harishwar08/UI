/**
 * How a business's agents say words such as its own name or a locality (docs/09 Phase 10.3), as
 * the browser and the server both need it: checking what an owner types, the words the speech
 * recogniser listens for, and a sample with the words said as set. Saving them and the provider
 * dictionary they become are in pronunciations.ts.
 */

export type Pronunciation = { word: string; sayAs: string };

export const PRONUNCIATION_LIMITS = {
  word: 60,
  sayAs: 80,
  // Also the most words a speech recogniser listens for.
  perBusiness: 100,
} as const;

// Cartesia's limits on the words its recogniser listens for (Phase 10 spike).
export const KEYTERM_LIMITS = { count: 100, chars: 1200 } as const;

/** The trimmed word and how to say it, or why they can't be saved. */
export function cleanPronunciation(word: unknown, sayAs: unknown): Pronunciation | { error: string } {
  const tidy = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
  const w = tidy(word);
  const s = tidy(sayAs);
  if (!/\p{L}/u.test(w)) return { error: "Type the word as the agent writes it." };
  if (!/\p{L}/u.test(s)) return { error: "Type how the word should sound." };
  if (w.length > PRONUNCIATION_LIMITS.word) return { error: `Keep the word to ${PRONUNCIATION_LIMITS.word} characters.` };
  if (s.length > PRONUNCIATION_LIMITS.sayAs) return { error: `Keep how it sounds to ${PRONUNCIATION_LIMITS.sayAs} characters.` };
  // Braces would read as a call variable; angle brackets as the provider's phonetic spelling.
  if (/[{}<>]/.test(w + s)) return { error: "Leave out { } and < > signs." };
  if (w.toLowerCase() === s.toLowerCase()) return { error: "How it sounds is the same as the word, so there's nothing to change." };
  return { word: w, sayAs: s };
}

/**
 * The words for the speech recogniser to listen for, in the order they were added, within
 * Cartesia's limits. Only its English and Hindi recogniser takes them, so other agents get none.
 */
export function keytermsFor(pronunciations: Pronunciation[]): { keyterms: string[]; left: number } {
  const keyterms: string[] = [];
  const seen = new Set<string>();
  let chars = 0;
  for (const { word } of pronunciations) {
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (keyterms.length >= KEYTERM_LIMITS.count || chars + word.length > KEYTERM_LIMITS.chars) continue;
    keyterms.push(word);
    chars += word.length;
  }
  return { keyterms, left: seen.size - keyterms.length };
}

/** One order for the same words however they were read, so the same set always hashes the same. */
export function canonicalPronunciations(pronunciations: Pronunciation[]): [string, string][] {
  return pronunciations
    .map((p): [string, string] => [p.word, p.sayAs])
    .sort(([a], [b]) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : a < b ? -1 : a > b ? 1 : 0));
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * `text` with each word said as set, for a spoken sample: whole words only, any case, longer
 * words first so "Kondapur Road" wins over "Kondapur". Works for words in any script.
 */
export function sayAsIn(text: string, pronunciations: Pronunciation[]): string {
  const ordered = [...pronunciations].sort((a, b) => b.word.length - a.word.length);
  if (!ordered.length) return text;
  const lookup = new Map(ordered.map((p) => [p.word.toLowerCase(), p.sayAs]));
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])(${ordered.map((p) => escaped(p.word)).join("|")})(?![\\p{L}\\p{N}\\p{M}])`, "giu");
  return text.replace(pattern, (found) => lookup.get(found.toLowerCase()) ?? found);
}
