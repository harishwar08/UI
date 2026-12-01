/**
 * The voices the Studio offers before Phase 10 builds the full voice library: Cartesia's
 * native Telugu voices, read from the account on 2026-10-23. Ids are Cartesia's own.
 */

import { VOICE_TIERS, type VoiceTierId } from "@/lib/billing/plans";

export type StudioVoice = { id: string; name: string; tier: VoiceTierId };

export const TELUGU_VOICES: StudioVoice[] = [
  { id: "292708e4-1200-4214-a3b7-f522a88c7284", name: "Divya", tier: "natural_pro" },
  { id: "4418bb06-8329-49a1-bb11-53bb64ca0547", name: "Shanti", tier: "natural_pro" },
  { id: "3a8e6fea-81e5-4d4d-8755-86093146cdb8", name: "Vidya", tier: "natural" },
  { id: "76961778-5ce4-4aa9-9cdf-66a029d61a8f", name: "Bhavani", tier: "natural" },
  { id: "cf061d8b-a752-4865-81a2-57570a6e0565", name: "Ramya", tier: "natural_pro" },
  { id: "07bc462a-c644-49f1-baf7-82d5599131be", name: "Sindhu", tier: "natural" },
  { id: "062c17da-6ab6-4ecc-9f8a-d2a3dace8003", name: "Deepthi", tier: "natural_pro" },
  { id: "330c4fa0-1da3-4c55-8e97-951bfd724e20", name: "Sarika", tier: "natural" },
  { id: "82c2afc8-ebbc-4802-8ccf-036dc0fa1e3b", name: "Charan", tier: "natural" },
  { id: "ebecd063-10f4-422e-a8ff-556ce5c4d4e4", name: "Pavan", tier: "natural" },
  { id: "38bded0a-3ab4-42d1-8e47-2e0b6b10ced9", name: "Vikram", tier: "natural" },
];

const NATURAL_PRO = new Set(TELUGU_VOICES.filter((v) => v.tier === "natural_pro").map((v) => v.id));

// Repeat Free's cloned voices (cloned-voices.ts) as last read, Natural Pro too. They change without a
// deploy, so they're noted here as they're read: the server reads them before it prices a call
// (knowClonedVoices), and the Studio notes the ones its voice list brings.
let clonedIds: ReadonlySet<string> = new Set();

export function noteClonedVoices(ids: Iterable<string>): void {
  clonedIds = new Set(ids);
}

/**
 * The tier a voice's calls are priced at: Natural Pro for the voices picked for it and Repeat Free's
 * cloned voices, Natural for any other, including other languages' voices, a business's own recorded
 * voice and a voice we don't know (none).
 */
export function voiceTier(voiceId: string | null | undefined): VoiceTierId {
  return voiceId && (NATURAL_PRO.has(voiceId) || clonedIds.has(voiceId)) ? "natural_pro" : "natural";
}

const names = (list: string[]) => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);

/**
 * The voices a tier covers, as owners read it: "Deepthi, Ramya, Shanti and Divya in Telugu", with "and every
 * other voice, in any language" on the tier unlisted voices fall into, so it stays true if the lists change.
 */
export function tierVoices(tier: VoiceTierId): string {
  const listed = TELUGU_VOICES.filter((v) => v.tier === tier).map((v) => v.name);
  const telugu = listed.length ? `${names(listed)} in Telugu` : "";
  if (tier === "natural_pro") return telugu ? `${telugu}, and every Repeat Free cloned voice` : "Every Repeat Free cloned voice";
  if (tier !== voiceTier(null)) return telugu;
  return telugu ? `${telugu}, and every other voice, in any language` : "Every other voice, in any language";
}

/** What a minute of talk in this voice costs, in paise. */
export function voiceRatePaise(voiceId: string | null | undefined): number {
  return VOICE_TIERS[voiceTier(voiceId)].ratePaise;
}
