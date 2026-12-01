import { CARTESIA_API, SONIC_MODEL } from "@/lib/cartesia/api";

/**
 * Hearing and speaking for the landing-page guide. Sarvam hears: it runs in Mumbai next to
 * our server, detects the language itself and transcribed Telugu mixed with English words
 * correctly in tests, where Cartesia's ink-whisper garbled it. Cartesia speaks, in the same
 * Telugu voice our phone agent uses.
 */

const SARVAM_STT = "https://api.sarvam.ai/speech-to-text";
const CARTESIA_VERSION = "2026-08-14";

/** "Divya", the Telangana-accented voice on our Cartesia phone agent. */
export const GUIDE_VOICE_ID = "292708e4-1200-4214-a3b7-f522a88c7284";

/** Raw 16-bit PCM is what the browser can schedule without decoding; 24 kHz keeps the voice clear. */
export const SPEECH_SAMPLE_RATE = 24000;

export function canHear(): boolean {
  return Boolean(process.env.SARVAM_API_KEY?.trim());
}

export function canSpeak(): boolean {
  return Boolean(process.env.CARTESIA_API_KEY?.trim());
}

export type Heard = { text: string; language: string | null };

/**
 * Sarvam usually answers in about 0.6 s but now and then stalls (once 11.9 s in testing). If the
 * first request hasn't answered by then, a second identical one goes out and the faster one wins.
 */
const BACKUP_AFTER_MS = 1500;
const GIVE_UP_AFTER_MS = 8000;

/** What the visitor said, and the language Sarvam detected (e.g. "te-IN"). */
export async function transcribe(audio: Blob, signal?: AbortSignal): Promise<Heard> {
  const attempts = new AbortController();
  const stop = () => attempts.abort();
  signal?.addEventListener("abort", stop);
  const giveUp = setTimeout(stop, GIVE_UP_AFTER_MS);
  try {
    const first = transcribeOnce(audio, attempts.signal);
    const backup = new Promise<Heard>((resolve, reject) => {
      let started = false;
      const start = () => {
        if (started || attempts.signal.aborted) return;
        started = true;
        transcribeOnce(audio, attempts.signal).then(resolve, reject);
      };
      const timer = setTimeout(start, BACKUP_AFTER_MS);
      // A quick failure is retried at once rather than after the wait.
      first.then(
        () => clearTimeout(timer),
        () => {
          clearTimeout(timer);
          start();
        },
      );
      attempts.signal.addEventListener("abort", () => reject(new Error("Sarvam speech-to-text took too long")));
    });
    return await Promise.any([first, backup]);
  } catch (err) {
    throw err instanceof AggregateError ? (err.errors[0] as Error) : err;
  } finally {
    clearTimeout(giveUp);
    signal?.removeEventListener("abort", stop);
    // Cancels the slower request.
    attempts.abort();
  }
}

async function transcribeOnce(audio: Blob, signal: AbortSignal): Promise<Heard> {
  const form = new FormData();
  form.append("file", audio, "speech.wav");
  form.append("model", "saaras:v3");
  // Codemix keeps English words in English letters inside Telugu or Hindi sentences.
  form.append("mode", "codemix");
  form.append("language_code", "unknown");

  const res = await fetch(SARVAM_STT, {
    method: "POST",
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY?.trim() ?? "" },
    body: form,
    signal,
  });
  const body = (await res.json().catch(() => null)) as { transcript?: string; language_code?: string | null; message?: string } | null;
  if (!res.ok) throw new Error(`Sarvam speech-to-text error (${res.status}): ${body?.message ?? res.statusText}`);
  return { text: body?.transcript?.trim() ?? "", language: body?.language_code ?? null };
}

const TANGLISH_WORDS =
  /\b(andi|ela|unnaru|meeru|kavali|cheppandi|namaskaram|namaste|bavunnara|enti|ledu|undhi|undi|avunu|chesi|matladu|matladathara|matladuthara|matladathaya|telugu|chudandi|ekkada|eppudu|kosam|nunchi|cheyandi)\b/i;

/** The Cartesia language for a piece of text, from its script or Tanglish words; the detected language breaks ties. */
export function speechLanguage(text: string, heard: string | null): string {
  if (/[ఀ-౿]/.test(text) || heard?.startsWith("te") || TANGLISH_WORDS.test(text)) return "te";
  if (/[஀-௿]/.test(text) || heard?.startsWith("ta")) return "ta";
  if (/[ಀ-೿]/.test(text) || heard?.startsWith("kn")) return "kn";
  if (/[ഀ-ൿ]/.test(text) || heard?.startsWith("ml")) return "ml";
  if (/[ঀ-৿]/.test(text) || heard?.startsWith("bn")) return "bn";
  if (/[ऀ-ॿ]/.test(text) || heard?.startsWith("hi")) return heard?.startsWith("mr") ? "mr" : "hi";
  return "en";
}

/**
 * Starts voicing one clause and returns its audio as it arrives: raw PCM at SPEECH_SAMPLE_RATE.
 * The request goes out at once, so the next clause is already being voiced while this one plays.
 */
export function speak(text: string, language: string, signal?: AbortSignal): AsyncGenerator<Buffer> {
  const response = fetch(`${CARTESIA_API}/tts/sse`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.CARTESIA_API_KEY?.trim() ?? ""}`,
      "Cartesia-Version": CARTESIA_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model_id: SONIC_MODEL,
      transcript: text,
      voice: { mode: "id", id: GUIDE_VOICE_ID },
      language,
      output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: SPEECH_SAMPLE_RATE },
    }),
    signal,
  });
  // Read later; without this an early failure would be an unhandled rejection until then.
  response.catch(() => {});
  return readSpeech(response);
}

async function* readSpeech(pending: Promise<Response>): AsyncGenerator<Buffer> {
  const res = await pending;
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Cartesia speech error (${res.status}): ${detail.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffered += decoder.decode(value, { stream: true });
    let end: number;
    while ((end = buffered.indexOf("\n\n")) >= 0) {
      const event = buffered.slice(0, end);
      buffered = buffered.slice(end + 2);
      const data = event.split("\n").find((line) => line.startsWith("data:"));
      if (!data) continue;
      const message = JSON.parse(data.slice(5)) as { type: string; data?: string; message?: string };
      if (message.type === "chunk" && message.data) yield Buffer.from(message.data, "base64");
      else if (message.type === "error") throw new Error(`Cartesia speech error: ${message.message ?? "unknown"}`);
      else if (message.type === "done") return;
    }
  }
}

/**
 * Splits streamed text into pieces worth voicing on their own. The first piece ends at the
 * first clause so the voice starts early; later ones end at sentences, which sound better.
 */
export class ClauseSplitter {
  private text = "";
  private first = true;

  push(delta: string): string[] {
    this.text += delta;
    const pieces: string[] = [];
    for (;;) {
      // A clause ends at punctuation followed by a space, so "1,499" and "9.30" aren't split.
      const pattern = this.first ? /[,.!?;:।]+(?=\s)/g : /[.!?।]+(?=\s)/g;
      let cut = -1;
      for (const match of this.text.matchAll(pattern)) {
        const end = match.index + match[0].length;
        // Too short to sound natural on its own ("Hi,"): wait for more.
        if (this.text.slice(0, end).trim().length >= 6) {
          cut = end;
          break;
        }
      }
      if (cut < 0) break;
      pieces.push(this.text.slice(0, cut).trim());
      this.text = this.text.slice(cut);
      this.first = false;
    }
    return pieces;
  }

  /** Whatever is left once the reply is complete. */
  flush(): string | null {
    const rest = this.text.trim();
    this.text = "";
    return rest || null;
  }
}
