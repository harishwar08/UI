import { StringOutputParser } from "@langchain/core/output_parsers";

import type { CallTranscriptTurn } from "@/lib/database.types";
import { getAnalysisModel } from "@/lib/voice/analysis-model";
import { extractJson } from "@/lib/voice/summarize-call";
import { inRightLetters, transcriptLanguage, TRANSCRIPT_VIEWS } from "@/lib/voice/transcript-views";
import type { AnalysisModel } from "@/lib/voice/vertex";

type Versions = Pick<CallTranscriptTurn, "script" | "latin" | "english">;
type Llm = AnalysisModel;

// Turns per request, so each answer stays well inside the token limit; batches run side by side.
const BATCH = 12;
const MAX_VERSION_LENGTH = 2000;

function version(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_VERSION_LENGTH) : undefined;
}

/** The versions in the right letters; one in the wrong letters is left out, so the turn reads as said there. */
function fitting(versions: Versions, language: string | null): Versions {
  return Object.fromEntries(
    TRANSCRIPT_VIEWS.flatMap((view) => {
      const text = versions[view];
      return text && inRightLetters(view, text, language) ? [[view, text]] : [];
    })
  ) as Versions;
}

async function rewriteBatch(llm: Llm, turns: CallTranscriptTurn[], language: string | null): Promise<Versions[]> {
  const lines = turns.map((turn, i) => `${i} ${turn.role === "agent" ? "Agent" : "Customer"}: ${turn.en_text}`);
  const scriptName = language ? `${language} script` : "the call's Indian language's own script";
  const prompt = `A phone call between a voice agent and a customer in India, written down turn by
turn${language ? `. The call is in ${language}, mixed with English words` : ""}. The agent's lines were typed in
English letters and the customer's are usually in their language's own script.

For every turn give three versions of exactly what was said:
- "script": the turn in ${scriptName}, every turn including the agent's. The
  agent's lines are typed in English letters, so spell them out in the script (for a
  Telugu call: "nenu Sam, meeru property chustunnara?" becomes "నేను సామ్, మీరు ప్రాపర్టీ
  చూస్తున్నారా?"). English words the speaker used go in the script too, as they sound.
- "latin": the same words in English letters, the way people type the language in chats
  (for Telugu: "meeru property chustunnara?"). The customer's lines are in the script, so
  spell them out in English letters. Keep English words in English.
- "english": what the turn means, in natural English.
${language ? "" : "If the call is only in English, all three are the English text.\n"}Do not add, drop, correct or summarise anything. Keep names, numbers and times as said.
Speech-to-text sometimes garbles a word in the customer's lines; tell what was meant from
the turns around it rather than guessing a new word.

Return ONLY a JSON object with one entry per turn:
{"turns": [{"i": <turn number>, "script": "...", "latin": "...", "english": "..."}]}

Turns:
${lines.join("\n")}

JSON:`;

  try {
    const parsed = extractJson(await llm.pipe(new StringOutputParser()).invoke(prompt));
    const entries: unknown[] = Array.isArray(parsed?.turns) ? parsed.turns : [];
    const byIndex = new Map<number, Record<string, unknown>>();
    for (const entry of entries) {
      if (entry && typeof entry === "object" && typeof (entry as { i?: unknown }).i === "number") {
        byIndex.set((entry as { i: number }).i, entry as Record<string, unknown>);
      }
    }
    return turns.map((_, i) => {
      const entry = byIndex.get(i);
      if (!entry) return {};
      return fitting({ script: version(entry.script), latin: version(entry.latin), english: version(entry.english) }, language);
    });
  } catch (err) {
    console.warn("[Transcript versions] Batch left as said:", err);
    return turns.map(() => ({}));
  }
}

async function rewrite(llm: Llm, turns: CallTranscriptTurn[], language: string | null): Promise<Versions[]> {
  const batches: CallTranscriptTurn[][] = [];
  for (let start = 0; start < turns.length; start += BATCH) batches.push(turns.slice(start, start + BATCH));
  return (await Promise.all(batches.map((batch) => rewriteBatch(llm, batch, language)))).flat();
}

async function rewriteWithRetry(llm: Llm, turns: CallTranscriptTurn[], language: string | null): Promise<Versions[]> {
  const versions = await rewrite(llm, turns, language);
  // Flash-Lite tends to copy an agent's line into the script version as it was typed; asked
  // again with only the turns it missed, it usually writes them in the script.
  const missed = versions.flatMap((turn, i) => (TRANSCRIPT_VIEWS.every((view) => turn[view]) ? [] : [i]));
  if (missed.length) {
    const again = await rewrite(llm, missed.map((i) => turns[i]!), language);
    missed.forEach((i, k) => {
      versions[i] = { ...again[k], ...versions[i] };
    });
  }
  return versions;
}

/**
 * The three versions of some turns of a call still going (a Studio test call), in `language`,
 * which the caller works out from the whole call so far. A turn the model could not rewrite
 * has none.
 */
export async function turnVersions(turns: CallTranscriptTurn[], language: string | null): Promise<Versions[]> {
  const llm = turns.length ? getAnalysisModel(4096) : null;
  return llm ? rewriteWithRetry(llm, turns, language) : turns.map(() => ({}));
}

/**
 * Adds three readable versions to each turn of a finished call: the call's language in its
 * own script, the same words in English letters, and English. The agent's model writes its
 * lines in English letters while the provider writes the customer's speech in Telugu script,
 * so neither form alone reads evenly. What was said (en_text) is never changed, and a turn
 * the model could not rewrite simply has no versions.
 */
export async function addTranscriptVersions(
  transcript: CallTranscriptTurn[] | null
): Promise<CallTranscriptTurn[] | null> {
  if (!transcript?.length) return transcript;
  const llm = getAnalysisModel(4096);
  if (!llm) return transcript;

  const versions = await rewriteWithRetry(llm, transcript, transcriptLanguage(transcript));
  return transcript.map((turn, i) => {
    // Versions from an earlier go, which may be the wrong letters, give way to these.
    const said = { ...turn };
    for (const view of TRANSCRIPT_VIEWS) delete said[view];
    return { ...said, ...versions[i] };
  });
}
