import type { CallTranscriptTurn } from "@/lib/database.types";

/**
 * How the owner reads a transcript: in the call's language and its own script, the same
 * words in English letters, or in English. translate-transcript.ts adds these versions to
 * each turn after a call.
 */
export type TranscriptView = "script" | "latin" | "english";

export const TRANSCRIPT_VIEWS: TranscriptView[] = ["script", "latin", "english"];

// Unicode blocks of the Indian scripts a call may be written in.
const SCRIPTS: { language: string; from: number; to: number }[] = [
  { language: "Hindi", from: 0x0900, to: 0x097f },
  { language: "Bengali", from: 0x0980, to: 0x09ff },
  { language: "Punjabi", from: 0x0a00, to: 0x0a7f },
  { language: "Gujarati", from: 0x0a80, to: 0x0aff },
  { language: "Odia", from: 0x0b00, to: 0x0b7f },
  { language: "Tamil", from: 0x0b80, to: 0x0bff },
  { language: "Telugu", from: 0x0c00, to: 0x0c7f },
  { language: "Kannada", from: 0x0c80, to: 0x0cff },
  { language: "Malayalam", from: 0x0d00, to: 0x0d7f },
];

// What people call the language typed in English letters, where it has a name of its own.
const LATIN_NAMES: Record<string, string> = { Telugu: "Tanglish", Hindi: "Hinglish" };

function scriptOf(char: string) {
  const code = char.codePointAt(0) ?? 0;
  return SCRIPTS.find((s) => code >= s.from && code <= s.to);
}

/**
 * The Indian language the call was held in, by the script of what the customer said and of
 * the versions, or null when there is none: a call held in English, or one where only the
 * agent spoke, in English letters, before the versions were made.
 */
export function transcriptLanguage(transcript: CallTranscriptTurn[]): string | null {
  const counts = new Map<string, number>();
  for (const turn of transcript) {
    for (const char of `${turn.en_text}${turn.script ?? ""}`) {
      const script = scriptOf(char);
      if (script) counts.set(script.language, (counts.get(script.language) ?? 0) + 1);
    }
  }
  let language: string | null = null;
  for (const [name, count] of counts) if (!language || count > counts.get(language)!) language = name;
  return language;
}

/** The name of the view's button for a call in this language. */
export function viewLabel(view: TranscriptView, language: string): string {
  if (view === "script") return language;
  if (view === "latin") return LATIN_NAMES[language] ?? `${language} in English letters`;
  return "English";
}

/**
 * Whether a version is in the letters it's meant to be in: the script version mostly in the
 * language's script, the English-letters one with none of it. An agent's line copied as it
 * was typed fails the first.
 */
export function inRightLetters(view: TranscriptView, text: string, language: string | null): boolean {
  if (!language || view === "english") return true;
  let own = 0;
  let latin = 0;
  for (const char of text) {
    if (scriptOf(char)) own++;
    else if (/[A-Za-z]/.test(char)) latin++;
  }
  return view === "script" ? own >= latin : own === 0;
}

/** Whether every turn has all three versions, each in the right letters, so nothing is left to make. */
export function hasTranscriptVersions(transcript: CallTranscriptTurn[] | null): boolean {
  if (!transcript?.length) return true;
  const language = transcriptLanguage(transcript);
  return transcript.every((turn) =>
    TRANSCRIPT_VIEWS.every((view) => {
      const text = turn[view];
      return Boolean(text) && inRightLetters(view, text!, language);
    })
  );
}

/** A Studio transcript line (practice.ts) as a call's turn, so it reads in the same views. */
export function lineAsTurn(line: { role: "agent" | "caller"; text: string }): CallTranscriptTurn {
  return { role: line.role === "agent" ? "agent" : "user", en_text: line.text };
}

/** A turn in the chosen view, or as it was said when that version is missing. */
export function turnText(turn: CallTranscriptTurn, view: TranscriptView | null): string {
  return (view && turn[view]?.trim()) || turn.en_text;
}
