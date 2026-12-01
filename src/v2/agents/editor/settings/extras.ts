import { ALL_LANGUAGES } from "../../fixtures";

/**
 * Settings the reference has that the Studio draft doesn't store yet. They live in the editor
 * for the session; everything else on the Settings tab is saved to the draft.
 */
export type SettingsExtras = {
  voiceName: string | null;
  perLanguageVoices: boolean;
  pitch: number;
  knowledgeBase: string | null;
  interrupt: boolean;
  eagerness: number;
  threshold: number;
  allowed: string[];
  autoDetect: boolean;
  switchAfter: number;
  indicNumbers: boolean;
  nudges: { id: string; text: string }[];
  hangUpAfterNudges: boolean;
  dictionary: string | null;
};

export const DEFAULT_EXTRAS: SettingsExtras = {
  voiceName: null,
  perLanguageVoices: false,
  pitch: 0,
  knowledgeBase: null,
  interrupt: true,
  eagerness: 0.35,
  threshold: 0.6,
  allowed: ALL_LANGUAGES.map((l) => l.code),
  autoDetect: true,
  switchAfter: 0.35,
  indicNumbers: true,
  nudges: [{ id: "nudge-1", text: "Hey, are you still on the call?" }],
  hangUpAfterNudges: true,
  dictionary: null,
};

/** A word under a slider, from low to high. */
export function stepWord(value: number, words: [string, string, string]): string {
  if (value < 0.34) return words[0];
  if (value < 0.67) return words[1];
  return words[2];
}
