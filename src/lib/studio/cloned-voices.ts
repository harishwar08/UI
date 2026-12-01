/**
 * Repeat Free's cloned voices: the voices cloned in the platform's own Cartesia account, offered to
 * every business in the Voice tab under "Repeat Free Cloned Voices" and priced as Natural Pro (the
 * user's choice, 2026-11-21). A voice a business records for itself lives in the same account but is
 * that business's own (the voices table, phase 42, and voice-access.ts), so it is never one of these.
 * Server only: uses the platform's API key and the service role.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import type { Database } from "@/lib/database.types";
import type { CartesiaVoice } from "@/lib/studio/voice-library";
import { noteClonedVoices } from "@/lib/studio/voices";

type AdminClient = SupabaseClient<Database>;

export type ClonedVoice = { id: string; name: string; tagline: string; gender: string; language: string };

// A voice cloned in Cartesia shows up in the Studio, and is priced as one, within this long.
const FRESH_MS = 5 * 60 * 1000;
const PAGES = 5;

let kept: { at: number; voices: ClonedVoice[] } | null = null;
let loading: Promise<ClonedVoice[]> | null = null;

async function load(supabase: AdminClient): Promise<ClonedVoice[]> {
  const found: CartesiaVoice[] = [];
  let after: string | null = null;
  for (let page = 0; page < PAGES; page++) {
    const query = new URLSearchParams({ is_owner: "true", limit: "100" });
    if (after) query.set("starting_after", after);
    const res = await fetch(`${CARTESIA_API}/voices?${query}`, { headers: cartesiaHeaders(), cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`Cartesia answered ${res.status} when listing our cloned voices`);
    const body = (await res.json()) as { data?: CartesiaVoice[]; has_more?: boolean; next_page?: string | null };
    found.push(...(body.data ?? []));
    if (!body.has_more || !body.next_page) break;
    after = body.next_page;
  }

  // Recordings a business made for itself stay its own, whatever state they're in.
  const { data, error } = await supabase.from("voices").select("provider_voice_id");
  if (error && error.code !== "42P01" && error.code !== "PGRST205") throw new Error(`couldn't read the businesses' own voices: ${error.message}`);
  const businesses = new Set((data ?? []).map((row) => row.provider_voice_id));

  return found
    .filter((v) => v.is_owner && v.status !== "inactive" && v.name && !businesses.has(v.id))
    .map((v) => ({ id: v.id, name: v.name ?? "", tagline: v.tagline ?? "", gender: v.gender ?? "", language: v.language ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Repeat Free's cloned voices, by name. Throws when Cartesia can't be asked and none were read before. */
export async function clonedVoices(supabase: AdminClient): Promise<ClonedVoice[]> {
  if (kept && Date.now() - kept.at < FRESH_MS) return kept.voices;
  loading ??= load(supabase)
    .then((voices) => {
      kept = { at: Date.now(), voices };
      noteClonedVoices(voices.map((v) => v.id));
      return voices;
    })
    .catch((err: Error) => {
      // A hiccup keeps the last list rather than dropping every clone to the cheaper price.
      if (kept) {
        console.warn(`[studio] kept the last cloned voices: ${err.message}`);
        return kept.voices;
      }
      throw err;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/**
 * Makes sure this server knows Repeat Free's cloned voices before it prices a call (voices.ts
 * voiceTier). Never throws: if Cartesia can't be asked, a clone is priced as Natural, never dearer.
 */
export async function knowClonedVoices(supabase: AdminClient): Promise<void> {
  try {
    await clonedVoices(supabase);
  } catch (err) {
    console.warn(`[billing] couldn't read Repeat Free's cloned voices; pricing them as Natural for now: ${(err as Error).message}`);
  }
}
