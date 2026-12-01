"use client";

import { Check, ChevronDown, Info, Search, X } from "lucide-react";
import { useState } from "react";

import { STUDIO_LANGUAGES, switchLanguages, type StudioLanguage } from "@/lib/studio/agent-config";

import { cn } from "../../../ui/cn";
import { ALL_LANGUAGES, languageLabel } from "../../fixtures";
import { SettingGroup, SettingRow, Slider, Toggle } from "../../ui/controls";
import { Popover } from "../../ui/Popover";
import { Select } from "../../ui/Select";
import type { AgentDraft } from "../useAgentDraft";
import { stepWord, type SettingsExtras } from "./extras";

type Props = { draft: AgentDraft; extras: SettingsExtras; setExtras: (patch: Partial<SettingsExtras>) => void };

const SHOWN_CHIPS = 2;

/** "Hindi × Bengali × +9 ×": the languages allowed, with a searchable checklist under it. */
function LanguagesAllowed({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chips = ALL_LANGUAGES.filter((l) => value.includes(l.code));
  const rest = chips.length - SHOWN_CHIPS;
  const shown = ALL_LANGUAGES.filter((l) => l.label.toLowerCase().includes(query.trim().toLowerCase()));
  const flip = (code: string) => onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="right"
      className="w-[12.5rem] p-0"
      trigger={
        <div className="flex h-9 w-[12.5rem] items-center gap-1 rounded-full border border-rf-line px-1.5">
          {chips.slice(0, SHOWN_CHIPS).map((l) => (
            <span key={l.code} className="inline-flex items-center gap-1 rounded-full border border-rf-line px-2 py-0.5 text-[0.7188rem]">
              {l.label}
              <button type="button" aria-label={`Remove ${l.label}`} onClick={() => flip(l.code)}>
                <X className="size-3 text-rf-muted" />
              </button>
            </span>
          ))}
          {rest > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rf-line px-2 py-0.5 text-[0.7188rem]">
              +{rest}
              <button type="button" aria-label="Keep only the first two" onClick={() => onChange(chips.slice(0, SHOWN_CHIPS).map((l) => l.code))}>
                <X className="size-3 text-rf-muted" />
              </button>
            </span>
          )}
          {chips.length === 0 && <span className="px-2 text-[0.7813rem] text-rf-subtle">Pick languages</span>}
          <button type="button" aria-label="Languages allowed" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="ml-auto flex size-6 items-center justify-center">
            <ChevronDown className={cn("size-4 text-rf-muted transition-transform", open && "rotate-180")} />
          </button>
        </div>
      }
    >
      <label className="flex items-center gap-2 border-b border-rf-line px-3 py-2.5">
        <Search className="size-4 text-rf-muted" />
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search..." className="min-w-0 flex-1 bg-transparent text-[0.8125rem] outline-none placeholder:text-rf-subtle" />
      </label>
      <div className="rf-scroll max-h-[12.5rem] overflow-y-auto p-1">
        {shown.map((l) => {
          const on = value.includes(l.code);
          return (
            <button key={l.code} type="button" role="menuitemcheckbox" aria-checked={on} onClick={() => flip(l.code)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.8125rem] hover:bg-rf-tile-hover">
              <span className="w-4 text-center text-[0.75rem] text-rf-muted">{l.glyph}</span>
              <span className="flex-1">{l.label}</span>
              <span className={cn("flex size-4 items-center justify-center rounded-[0.25rem] border transition-colors", on ? "border-rf-ink bg-rf-ink" : "border-rf-line-strong")}>
                {on && <Check className="size-3 text-white" strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
    </Popover>
  );
}

/** Language personalisation: switching mid-call, which languages, and the one the call opens in. */
export function LanguageSection({ draft, extras, setExtras }: Props) {
  const { languages } = draft.config;
  const switching = languages.extra.length > 0;
  const setLanguages = (main: StudioLanguage, on: boolean) =>
    draft.update((c) => ({ ...c, languages: { main, extra: on ? switchLanguages(main).slice(0, 2) : [] } }));

  return (
    <SettingGroup title="Language personalisation">
      <SettingRow title="Switch language during call" hint="Follow along when the caller switches languages">
        <Toggle on={switching} onChange={(on) => setLanguages(languages.main, on)} label="Switch language during call" />
      </SettingRow>
      <SettingRow title="Languages allowed" hint="Languages the agent can understand and reply in">
        <LanguagesAllowed value={extras.allowed} onChange={(allowed) => setExtras({ allowed })} />
      </SettingRow>
      <SettingRow title="Auto-detected language switch" hint="Match the caller's language using the allowed set above.">
        <Toggle on={extras.autoDetect} onChange={(autoDetect) => setExtras({ autoDetect })} label="Auto-detected language switch" />
      </SettingRow>
      <SettingRow title="Switch after" hint="How long to listen before switching language">
        <Slider label="Switch after" ticks={5} min={0} max={1} value={extras.switchAfter} caption={stepWord(extras.switchAfter, ["Quick", "Balanced", "Careful"])} onChange={(switchAfter) => setExtras({ switchAfter })} />
      </SettingRow>
      <SettingRow title="Starting language" hint="The language the agent opens the call in">
        <span title="Callers hear the greeting in this language first">
          <Info className="size-4 text-rf-muted" />
        </span>
        <Select
          label="Starting language"
          className="w-[8.125rem]"
          align="right"
          value={languages.main}
          options={STUDIO_LANGUAGES.map((l) => ({ value: l.code, label: l.label, icon: <span className="text-[0.75rem]">{ALL_LANGUAGES.find((a) => a.code === l.code)?.glyph}</span> }))}
          onChange={(main) => setLanguages(main, switching)}
        />
      </SettingRow>
      <SettingRow title="Output numbers in Indic" hint={`Converts numbers to Indic format. E.g. '500' → 'paanch sau'`}>
        <Toggle on={extras.indicNumbers} onChange={(indicNumbers) => setExtras({ indicNumbers })} label="Output numbers in Indic" />
      </SettingRow>
      <span className="sr-only">Starting in {languageLabel(languages.main)}</span>
    </SettingGroup>
  );
}
