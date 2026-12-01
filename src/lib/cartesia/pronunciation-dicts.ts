/**
 * Cartesia pronunciation dictionaries: a list of words and how to say them, which an agent's
 * voice follows once its config names the dictionary (audio.output.pronunciation_dictionary_id).
 * The Studio makes one per set of a business's words (src/lib/studio/pronunciations.ts).
 */

import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import type { Pronunciation } from "@/lib/studio/pronunciation-rules";

/** Where dictionaries are kept; Cartesia's own, or a stand-in for tests. */
export type DictionaryStore = {
  create(name: string, words: Pronunciation[]): Promise<string>;
  // "in_use" while an agent still names it: Cartesia refuses to delete it then.
  remove(id: string): Promise<"deleted" | "in_use">;
};

export const cartesiaDictionaries: DictionaryStore = {
  async create(name, words) {
    const res = await fetch(`${CARTESIA_API}/pronunciation-dicts/`, {
      method: "POST",
      headers: cartesiaHeaders(),
      body: JSON.stringify({
        name,
        access: "private",
        // Any case, as agents write a name however the sentence has it.
        items: words.map((w) => ({ text: w.word, pronunciation: w.sayAs, case_sensitive: false })),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => null)) as { id?: unknown; message?: unknown } | null;
    if (!res.ok || typeof body?.id !== "string") {
      throw new Error(`Cartesia answered ${res.status} when saving how words are said${typeof body?.message === "string" ? `: ${body.message}` : ""}`);
    }
    return body.id;
  },

  async remove(id) {
    const res = await fetch(`${CARTESIA_API}/pronunciation-dicts/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: cartesiaHeaders(),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 409) return "in_use";
    // Already gone is as good as deleted.
    if (res.ok || res.status === 404) return "deleted";
    throw new Error(`Cartesia answered ${res.status} when removing a pronunciation dictionary`);
  },
};
