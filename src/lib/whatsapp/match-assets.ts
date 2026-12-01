import type { WhatsAppAsset } from "@/lib/database.types";

export type MatchableAsset = Pick<WhatsAppAsset, "id" | "kind" | "title" | "tags" | "is_default" | "enabled" | "sort_order">;

// Words that say how to send something rather than which thing, so a title never needs them to match.
const GENERIC = new Set([
  "a", "an", "the", "of", "for", "and", "me", "my", "your", "all", "some", "more", "please", "send", "share",
  "whatsapp", "photo", "pic", "picture", "image", "detail", "info", "information", "file", "pdf",
]);

function words(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    // "photos" asks for "photo", "plans" for "plan".
    .map((word) => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
}

/** Every run of one to three words, without spaces, so "3 BHK" finds the tag "3BHK" and "floorplan" finds "floor plan". */
function phrases(text: string): Set<string> {
  const list = words(text);
  const found = new Set<string>();
  for (let start = 0; start < list.length; start++) {
    for (let length = 1; length <= 3 && start + length <= list.length; length++) {
      found.add(list.slice(start, start + length).join(""));
    }
  }
  return found;
}

/**
 * How well a file fits what the caller asked for: one point per tag the request names, and one
 * when it names every telling word of the title. Zero is no match.
 */
export function matchScore(asset: Pick<MatchableAsset, "title" | "tags">, item: string): number {
  const asked = phrases(item);
  const tags = new Set(asset.tags.map((tag) => words(tag).join("")).filter(Boolean));
  let score = [...tags].filter((tag) => asked.has(tag)).length;
  const telling = words(asset.title).filter((word) => !GENERIC.has(word));
  const askedWords = new Set(words(item));
  if (telling.length > 0 && telling.every((word) => askedWords.has(word))) score++;
  return score;
}

export function matchesRequest(asset: Pick<MatchableAsset, "title" | "tags">, item: string): boolean {
  return matchScore(asset, item) > 0;
}

/** For each thing asked for, the files that fit it best, so "the 3BHK floor plan" doesn't also bring the 2BHK one. */
function bestMatches<T extends MatchableAsset>(usable: T[], items: string[]): T[] {
  const picked = new Set<T>();
  for (const item of items) {
    const scores = usable.map((asset) => matchScore(asset, item));
    const best = Math.max(0, ...scores);
    if (best) usable.forEach((asset, i) => scores[i] === best && picked.add(asset));
  }
  return usable.filter((asset) => picked.has(asset));
}

/**
 * The files a follow-up sends, first one first. What the caller asked for by name wins (for
 * each thing asked, the files that fit it best); a
 * caller who just wanted "the details" gets the business's default files, or its first ones
 * when none is marked default. The first file goes on the template, which takes a photo or a
 * document, so a video is never first; with nothing but videos, nothing can open the chat.
 */
export function pickFollowupAssets<T extends MatchableAsset>(assets: T[], items: string[], max: number): T[] {
  const usable = assets.filter((asset) => asset.enabled).sort((a, b) => a.sort_order - b.sort_order);
  const matched = bestMatches(usable, items);
  const defaults = usable.filter((asset) => asset.is_default);
  const chosen = matched.length ? matched : defaults.length ? defaults : usable;

  const first = chosen.findIndex((asset) => asset.kind !== "video");
  if (first < 0) return [];
  return [chosen[first], ...chosen.filter((_, index) => index !== first)].slice(0, Math.max(1, max));
}
