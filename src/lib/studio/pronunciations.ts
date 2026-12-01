/**
 * How a business's agents say words (phase 42): business names, localities, product names. They
 * belong to the business, so every agent says them the same way, and they are changed from any
 * agent's Voice tab. Publishing turns them into a provider pronunciation dictionary. One is made
 * per set of words and never edited, its id kept against the words' hash (pronunciation_dicts):
 * the same words reuse it, and an agent keeps the words it was published with until it's
 * published again. The daily sweep removes the ones no agent uses any more.
 */

import { createHash } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { cartesiaDictionaries, type DictionaryStore } from "@/lib/cartesia/pronunciation-dicts";
import type { Database } from "@/lib/database.types";
import { PRONUNCIATION_LIMITS, canonicalPronunciations, cleanPronunciation, type Pronunciation } from "@/lib/studio/pronunciation-rules";

type AdminClient = SupabaseClient<Database>;

export type PronunciationItem = Pronunciation & { id: string };

export type PronunciationResult = { ok: true } | { ok: false; error: string; status: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOT_SET_UP: PronunciationResult = { ok: false, error: "Setting how words are said isn't switched on yet.", status: 503 };
const TRY_AGAIN: PronunciationResult = { ok: false, error: "Couldn't save that just now. Try again.", status: 503 };
const TAKEN: PronunciationResult = { ok: false, error: "That word is already in the list. Change it there instead.", status: 409 };

// Before phase 42 is pushed the tables aren't there.
function missingTable(error: { code?: string } | null): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/** The business's words in the order they were added: none before phase 42, null when they can't be read. */
export async function listPronunciations(supabase: AdminClient, businessId: string): Promise<PronunciationItem[] | null> {
  const { data, error } = await supabase
    .from("pronunciations")
    .select("id, word, say_as")
    .eq("business_id", businessId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) {
    if (missingTable(error)) return [];
    console.error(`[Studio] couldn't read pronunciations for ${businessId}: ${error.message}`);
    return null;
  }
  return (data ?? []).map((row) => ({ id: row.id, word: row.word, sayAs: row.say_as }));
}

export async function addPronunciation(
  supabase: AdminClient,
  owner: { userId: string; businessId: string },
  input: { word: unknown; sayAs: unknown }
): Promise<PronunciationResult> {
  const clean = cleanPronunciation(input.word, input.sayAs);
  if ("error" in clean) return { ok: false, error: clean.error, status: 400 };
  const list = await listPronunciations(supabase, owner.businessId);
  if (!list) return TRY_AGAIN;
  if (list.some((p) => p.word.toLowerCase() === clean.word.toLowerCase())) return TAKEN;
  if (list.length >= PRONUNCIATION_LIMITS.perBusiness) {
    return { ok: false, error: `You can set up to ${PRONUNCIATION_LIMITS.perBusiness} words. Remove one you don't need first.`, status: 400 };
  }
  const { error } = await supabase
    .from("pronunciations")
    .insert({ business_id: owner.businessId, word: clean.word, say_as: clean.sayAs, created_by: owner.userId });
  if (!error) return { ok: true };
  if (error.code === "23505") return TAKEN;
  return missingTable(error) ? NOT_SET_UP : TRY_AGAIN;
}

export async function updatePronunciation(
  supabase: AdminClient,
  businessId: string,
  id: unknown,
  input: { word: unknown; sayAs: unknown },
  now = new Date()
): Promise<PronunciationResult> {
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "That word isn't in your list.", status: 404 };
  const clean = cleanPronunciation(input.word, input.sayAs);
  if ("error" in clean) return { ok: false, error: clean.error, status: 400 };
  const { data, error } = await supabase
    .from("pronunciations")
    .update({ word: clean.word, say_as: clean.sayAs, updated_at: now.toISOString() })
    .eq("id", id)
    .eq("business_id", businessId)
    .select("id");
  if (error) return error.code === "23505" ? TAKEN : missingTable(error) ? NOT_SET_UP : TRY_AGAIN;
  return data?.length ? { ok: true } : { ok: false, error: "That word isn't in your list.", status: 404 };
}

/** Agents keep saying it the old way until they're published again, as with any change. */
export async function removePronunciation(supabase: AdminClient, businessId: string, id: unknown): Promise<PronunciationResult> {
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "That word isn't in your list.", status: 404 };
  const { error } = await supabase.from("pronunciations").delete().eq("id", id).eq("business_id", businessId);
  if (error) return missingTable(error) ? NOT_SET_UP : TRY_AGAIN;
  return { ok: true };
}

/** The same words give the same hash whatever order they were read in. */
export function pronunciationsHash(pronunciations: Pronunciation[]): string {
  return createHash("sha256").update(JSON.stringify(canonicalPronunciations(pronunciations))).digest("hex");
}

/**
 * The provider dictionary for these words, made the first time they're published; null when
 * there are none. Throws when it can't be read or made, so a publish never drops the words an
 * agent says.
 */
export async function pronunciationDictionary(
  supabase: AdminClient,
  businessId: string,
  pronunciations: Pronunciation[],
  store: DictionaryStore = cartesiaDictionaries,
  now = new Date()
): Promise<string | null> {
  if (!pronunciations.length) return null;
  const hash = pronunciationsHash(pronunciations);
  // Every engine call reads the dictionary, so it's marked used only when the mark is getting old:
  // one marked within MARK_FRESH_MS is far from the sweep's SWEEP_AFTER_MS, so the sweep can't
  // take it while it's on its way onto an agent. An older one is marked in the same step as it's
  // read, as every read was before: a row the sweep took first reads as none, and a new one is made.
  const claim = async () => {
    const { data: row, error: readError } = await supabase
      .from("pronunciation_dicts")
      .select("provider_dict_id, last_used_at")
      .eq("business_id", businessId)
      .eq("content_hash", hash)
      .maybeSingle();
    if (readError) throw new Error(`Couldn't read how your words are said: ${readError.message}`);
    if (!row) return null;
    // A mark ahead of this clock (another server's ran fast) is put right rather than trusted.
    const age = now.getTime() - Date.parse(row.last_used_at);
    if (age >= 0 && age < MARK_FRESH_MS) return row.provider_dict_id;
    const { data, error } = await supabase
      .from("pronunciation_dicts")
      .update({ last_used_at: now.toISOString() })
      .eq("business_id", businessId)
      .eq("content_hash", hash)
      .select("provider_dict_id")
      .maybeSingle();
    if (error) throw new Error(`Couldn't read how your words are said: ${error.message}`);
    return data?.provider_dict_id ?? null;
  };

  const existing = await claim();
  if (existing) return existing;
  const words = canonicalPronunciations(pronunciations).map(([word, sayAs]) => ({ word, sayAs }));
  const created = await store.create(`Studio ${businessId.slice(0, 8)} ${hash.slice(0, 12)}`, words);
  const { error } = await supabase
    .from("pronunciation_dicts")
    .insert({ business_id: businessId, content_hash: hash, provider_dict_id: created, last_used_at: now.toISOString() });
  if (!error) return created;

  // Another publish made the same words' dictionary first: use that one, and drop ours.
  await store.remove(created).catch(() => undefined);
  const theirs = error.code === "23505" ? await claim() : null;
  if (theirs) return theirs;
  throw new Error(`Couldn't keep the dictionary of how your words are said: ${error.message}`);
}

// A dictionary used this recently may be on its way onto an agent, so the sweep leaves it.
const SWEEP_AFTER_MS = 24 * 60 * 60 * 1000;
// A use mark younger than this isn't written again (pronunciationDictionary): half the sweep's
// wait, so a dictionary read without a new mark still has half a day before the sweep could take it.
const MARK_FRESH_MS = SWEEP_AFTER_MS / 2;
const SWEEP_BATCH = 50;

/**
 * Removes dictionaries no agent uses any more, so they don't pile up as words change. The
 * provider refuses to delete one an agent or test copy still names; that one is kept and checked
 * again a day later, behind the rest. A version put back later makes its words' dictionary again.
 * Stops starting new removals after `until`, so the daily run ends inside its time.
 */
export async function sweepDictionaries(
  supabase: AdminClient,
  store: DictionaryStore = cartesiaDictionaries,
  now = new Date(),
  until = Infinity
): Promise<{ removed: number; kept: number; failed: number }> {
  const report = { removed: 0, kept: 0, failed: 0 };
  const { data, error } = await supabase
    .from("pronunciation_dicts")
    .select("business_id, content_hash, provider_dict_id, created_at, last_used_at")
    .lt("last_used_at", new Date(now.getTime() - SWEEP_AFTER_MS).toISOString())
    .order("last_used_at", { ascending: true })
    .limit(SWEEP_BATCH);
  if (error) {
    if (!missingTable(error)) console.error(`[Studio] couldn't read pronunciation dictionaries to sweep: ${error.message}`);
    return report;
  }
  for (const row of data ?? []) {
    if (Date.now() >= until) break;
    // The row goes first, and only if nothing used it since it was read, so a row never names a
    // dictionary that's gone: a publish meanwhile finds none and makes its own.
    const { data: taken, error: takeError } = await supabase
      .from("pronunciation_dicts")
      .delete()
      .eq("business_id", row.business_id)
      .eq("content_hash", row.content_hash)
      .eq("last_used_at", row.last_used_at)
      .select("provider_dict_id");
    if (takeError) {
      console.error(`[Studio] couldn't sweep pronunciation dictionary ${row.provider_dict_id}: ${takeError.message}`);
      report.failed++;
      continue;
    }
    if (!taken?.length) continue;

    let outcome: "deleted" | "in_use" | "failed";
    try {
      outcome = await store.remove(row.provider_dict_id);
    } catch (err) {
      console.error(`[Studio] couldn't sweep pronunciation dictionary ${row.provider_dict_id}: ${(err as Error).message}`);
      outcome = "failed";
    }
    if (outcome === "deleted") {
      report.removed++;
      continue;
    }
    // Still named by an agent, or not removed this time: put the row back, to check in a day.
    const { error: backError } = await supabase.from("pronunciation_dicts").insert({ ...row, last_used_at: now.toISOString() });
    if (backError) console.error(`[Studio] pronunciation dictionary ${row.provider_dict_id} was kept but couldn't be recorded again: ${backError.message}`);
    if (outcome === "in_use") report.kept++;
    else report.failed++;
  }
  return report;
}
