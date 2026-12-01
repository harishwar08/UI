/**
 * Cartesia's public voice library for the Studio's Voice tab, and short spoken samples.
 * Server only: both use the platform's API key. Our own account's voices aren't part of the
 * library: Repeat Free's cloned voices get their own section (cloned-voices.ts), and a business's
 * recorded voice is only ever its own.
 */

import { SITE_NAME } from "@/landing/content";
import { CARTESIA_API, SONIC_MODEL } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import { DEFAULT_AGENT_CONFIG, type StudioLanguage } from "@/lib/studio/agent-config";

export type LibraryVoice = { id: string; name: string; tagline: string; gender: string; native: boolean };

/** One of Repeat Free's cloned voices as the Voice tab lists it, with the language it was cloned in. */
export type ClonedLibraryVoice = LibraryVoice & { language: string };

const DAY_SECONDS = 24 * 60 * 60;
const CACHE_MS = DAY_SECONDS * 1000;
const PAGES = 3;
const cache = new Map<string, { at: number; voices: LibraryVoice[] }>();

/**
 * A voice's Listen sample, about five seconds at normal speed, so trying a few voices is quick. Never the
 * business's name. The Telugu line is the owner's own wording: a call from us, in English letters as calls
 * write Telugu, spelled so the voices say నుంచి and చేస్తున్నా ("nuche" and "cheythuna" came out wrong). The
 * others say hello by name and ask how the voice sounds. No words that change with the speaker's gender,
 * since the voice may be either. Each takes the name, or none when there's none to say.
 */
const INTROS: Record<StudioLanguage, (name?: string) => string> = {
  te: () => `Hi andi, nenu ${SITE_NAME} nunchi call chesthunna.`,
  hi: (n) => (n ? `हाय जी, मैं ${n}। मेरी आवाज़ कैसी है? अच्छी लगी?` : "हाय जी! मेरी आवाज़ कैसी है? अच्छी लगी?"),
  en: (n) => (n ? `Hi there, I'm ${n}. How does my voice sound? Do you like it?` : "Hi there! How does my voice sound? Do you like it?"),
  ta: (n) => (n ? `ஹாய், நான் ${n}. என் voice எப்படி இருக்கு? நல்லா இருக்கா?` : "ஹாய்! என் voice எப்படி இருக்கு? நல்லா இருக்கா?"),
  kn: (n) => (n ? `ಹಾಯ್ ರೀ, ನಾನು ${n}. ನನ್ನ voice ಹೇಗಿದೆ? ಚೆನ್ನಾಗಿದೆಯಾ?` : "ಹಾಯ್ ರೀ! ನನ್ನ voice ಹೇಗಿದೆ? ಚೆನ್ನಾಗಿದೆಯಾ?"),
  ml: (n) => (n ? `ഹായ്, ഞാൻ ${n}. എന്റെ voice എങ്ങനെയുണ്ട്? കൊള്ളാമോ?` : "ഹായ്! എന്റെ voice എങ്ങനെയുണ്ട്? കൊള്ളാമോ?"),
  mr: (n) => (n ? `हाय, मी ${n}. माझा आवाज कसा वाटला? छान आहे ना?` : "हाय! माझा आवाज कसा वाटला? छान आहे ना?"),
  bn: (n) => (n ? `হাই, আমি ${n}। আমার গলাটা কেমন লাগছে? ভালো তো?` : "হাই! আমার গলাটা কেমন লাগছে? ভালো তো?"),
  gu: (n) => (n ? `હાય, હું ${n}. મારો અવાજ કેવો લાગે છે? સારો છે ને?` : "હાય! મારો અવાજ કેવો લાગે છે? સારો છે ને?"),
};

// Past this the hello runs long, so a longer name is left out of it.
const INTRO_NAME_MAX = 24;

/**
 * The short hello for a voice's Listen button. Without a name to say (none, too long, or the "New agent"
 * every agent starts with) the same hello plays without one.
 */
export function introLine(language: StudioLanguage, agentName: string): string {
  const name = agentName.replace(/\s+/g, " ").trim();
  return INTROS[language](name && name.length <= INTRO_NAME_MAX && name !== DEFAULT_AGENT_CONFIG.identity.name ? name : undefined);
}

export type CartesiaVoice = {
  id: string;
  name?: string;
  tagline?: string;
  gender?: string;
  is_owner?: boolean;
  status?: string;
  language?: string;
  accents?: { locale?: string; is_native?: boolean }[];
};

/**
 * Public voices that speak one language, native speakers first. Cartesia also lists voices from
 * other languages that can speak this one with an accent; `native` tells them apart. Cached for
 * a day, in Next's fetch cache and per server.
 */
export async function listVoices(language: StudioLanguage): Promise<LibraryVoice[]> {
  const hit = cache.get(language);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.voices;

  const found: CartesiaVoice[] = [];
  let after: string | null = null;
  for (let page = 0; page < PAGES; page++) {
    const query = new URLSearchParams({ language, limit: "100" });
    if (after) query.set("starting_after", after);
    const res = await fetch(`${CARTESIA_API}/voices?${query}`, { headers: cartesiaHeaders(), next: { revalidate: DAY_SECONDS }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Cartesia answered ${res.status} when listing voices`);
    const body = (await res.json()) as { data?: CartesiaVoice[]; has_more?: boolean; next_page?: string | null };
    found.push(...(body.data ?? []));
    if (!body.has_more || !body.next_page) break;
    after = body.next_page;
  }

  const voices = toLibraryVoices(found, language);
  cache.set(language, { at: Date.now(), voices });
  return voices;
}

/**
 * A native speaker's voice for a new agent in `language`, a woman's first like the Telugu default;
 * null when Cartesia has none or can't be asked, so the agent keeps the default.
 */
export async function nativeVoiceFor(language: StudioLanguage): Promise<string | null> {
  try {
    const native = (await listVoices(language)).filter((v) => v.native);
    return (native.find((v) => v.gender === "feminine") ?? native[0])?.id ?? null;
  } catch (err) {
    console.warn(`[studio] no native ${language} voice for a new agent: ${(err as Error).message}`);
    return null;
  }
}

/** Cartesia's voice list as the Studio offers it: no voices of our own account, native speakers first. */
export function toLibraryVoices(found: CartesiaVoice[], language: StudioLanguage): LibraryVoice[] {
  return found
    .filter((v) => !v.is_owner && v.status !== "inactive" && v.name)
    .map((v) => ({
      id: v.id,
      name: v.name ?? "",
      tagline: v.tagline ?? "",
      gender: v.gender ?? "",
      native: v.language === language || (v.accents ?? []).some((a) => a.is_native && a.locale?.startsWith(`${language}-`)),
    }))
    .sort((a, b) => Number(b.native) - Number(a.native) || a.name.localeCompare(b.name));
}

/** A voice saying `text` in `language` at the agent's speed and volume, as MP3. */
export async function speakSample(
  voiceId: string,
  text: string,
  language: StudioLanguage,
  sound: { speed: number; volume: number }
): Promise<ArrayBuffer> {
  const res = await fetch(`${CARTESIA_API}/tts/bytes`, {
    method: "POST",
    headers: cartesiaHeaders(),
    body: JSON.stringify({
      model_id: SONIC_MODEL,
      transcript: text,
      voice: { mode: "id", id: voiceId },
      language,
      output_format: { container: "mp3", sample_rate: 24000, bit_rate: 64000 },
      generation_config: { speed: sound.speed, volume: sound.volume },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Cartesia answered ${res.status} when voicing the sample`);
  return res.arrayBuffer();
}
