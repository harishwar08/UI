"use client";

import type { AgentDraft } from "../useAgentDraft";
import { EnvironmentSection, ListeningSection, ThinkingSection } from "./BehaviourSections";
import { CallActionsSection } from "./CallActionsSection";
import type { SettingsExtras } from "./extras";
import { LanguageSection } from "./LanguageSection";
import { SpeakingSection } from "./SpeakingSection";

/** Settings: one long scroll of grouped rows, each saved a moment after it changes. */
export function SettingsTab({ draft, extras, onExtras }: { draft: AgentDraft; extras: SettingsExtras; onExtras: (next: SettingsExtras) => void }) {
  const setExtras = (patch: Partial<SettingsExtras>) => onExtras({ ...extras, ...patch });
  const props = { draft, extras, setExtras };
  return (
    <div className="mx-auto w-full max-w-[42.625rem] pb-16">
      <SpeakingSection {...props} />
      <ThinkingSection {...props} />
      <ListeningSection extras={extras} setExtras={setExtras} />
      <EnvironmentSection draft={draft} />
      <LanguageSection {...props} />
      <CallActionsSection {...props} />
    </div>
  );
}
