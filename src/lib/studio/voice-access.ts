/**
 * Which voices a business may put on its agents. Every business's recorded voices live in the
 * platform's one Cartesia account, so a voice id alone proves nothing: a recorded voice is usable
 * only by the business that recorded it (the voices table, phase 42). Any other id must be one of
 * Cartesia's public voices or one of Repeat Free's cloned voices: the account's own voices that no
 * business recorded (cloned-voices.ts), which every business may use. Checked wherever a voice
 * reaches Cartesia for a business: publish, the test copy and the Voice tab's Listen.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import type { Database } from "@/lib/database.types";
import { DEFAULT_VOICE_ID } from "@/lib/studio/agent-config";
import { TELUGU_VOICES } from "@/lib/studio/voices";

type AdminClient = SupabaseClient<Database>;

export type VoiceCheck = { ok: true } | { ok: false; reason: "not_yours" | "unknown" | "unreadable" };

// Public voices we already know, so the usual picks need no lookup.
const KNOWN_PUBLIC = new Set([DEFAULT_VOICE_ID, ...TELUGU_VOICES.map((v) => v.id)]);

// Whether Cartesia lists a voice as public, per server for a day; only definite answers are kept.
const DAY_MS = 24 * 60 * 60 * 1000;
const looked = new Map<string, { at: number; answer: "public" | "private" | "missing" }>();

async function libraryAnswer(voiceId: string): Promise<"public" | "private" | "missing" | null> {
  const hit = looked.get(voiceId);
  if (hit && Date.now() - hit.at < DAY_MS) return hit.answer;
  let answer: "public" | "private" | "missing";
  try {
    const res = await fetch(`${CARTESIA_API}/voices/${encodeURIComponent(voiceId)}`, { headers: cartesiaHeaders(), cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (res.status === 404) answer = "missing";
    else if (!res.ok) return null;
    else {
      const voice = (await res.json()) as { is_owner?: boolean };
      // Our own account's voices: a business's recording (the voices table) or a Repeat Free clone.
      answer = voice.is_owner === false ? "public" : "private";
    }
  } catch {
    return null;
  }
  looked.set(voiceId, { at: Date.now(), answer });
  return answer;
}

/**
 * Whether `businessId` may use `voiceId`. `already` is a voice the agent was published with, which
 * stays usable, as clones made before phase 42 have no owner recorded. A recording the owner hasn't
 * kept yet can be listened to (`pending`) but not published.
 */
export async function voiceAllowed(
  supabase: AdminClient,
  businessId: string,
  voiceId: string,
  options: { already?: string | null; pending?: boolean } = {}
): Promise<VoiceCheck> {
  if (voiceId === options.already || KNOWN_PUBLIC.has(voiceId)) return { ok: true };

  const { data, error } = await supabase.from("voices").select("business_id, status").eq("provider_voice_id", voiceId).maybeSingle();
  if (error && error.code !== "42P01" && error.code !== "PGRST205") return { ok: false, reason: "unreadable" };
  if (data) return data.business_id === businessId && (data.status === "saved" || options.pending) ? { ok: true } : { ok: false, reason: "not_yours" };

  const answer = await libraryAnswer(voiceId);
  // One of our account's own voices that no business recorded (the voices table found none above):
  // a Repeat Free cloned voice, open to every business.
  if (answer === "public" || answer === "private") return { ok: true };
  if (answer === "missing") return { ok: false, reason: "unknown" };
  return { ok: false, reason: "unreadable" };
}

/** What to tell the owner when a voice can't be used. */
export function voiceProblem(check: Extract<VoiceCheck, { ok: false }>): string {
  if (check.reason === "not_yours") return "That voice isn't one of yours. Pick another under Voice.";
  if (check.reason === "unknown") return "That voice no longer exists. Pick another under Voice.";
  return "Couldn't check the agent's voice just now. Try again in a moment.";
}
