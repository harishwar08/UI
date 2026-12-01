"use client";

import { Braces, Globe, Info, Settings } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { STUDIO_LANGUAGES, type StudioLanguage } from "@/lib/studio/agent-config";

import { ease } from "../../../motion";
import type { InputVariable } from "../../fixtures";
import { languageLabel } from "../../fixtures";
import { TextInput } from "../../ui/controls";
import { Select } from "../../ui/Select";

export type TestSetup = { language: StudioLanguage; values: Record<string, string> };

/** The test panel's "Setup" card: closed it reads "Hindi | {} 2/2"; open, the language and each variable. */
export function SetupCard({
  open,
  onToggle,
  setup,
  onSetup,
  variables,
}: {
  open: boolean;
  onToggle: () => void;
  setup: TestSetup;
  onSetup: (s: TestSetup) => void;
  variables: InputVariable[];
}) {
  const filled = variables.filter((v) => (setup.values[v.id] ?? v.value).trim()).length;
  return (
    <motion.div layout transition={ease.soft} className="overflow-hidden rounded-2xl border border-rf-line bg-rf-card">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex h-[2.625rem] w-full items-center gap-2 px-3.5 text-left">
        <Settings className="size-4 text-rf-ink-2" />
        <span className="flex-1 text-[0.875rem]">Setup</span>
        {open ? (
          <span className="text-[0.7188rem] text-rf-subtle">Tap to close</span>
        ) : (
          <span className="flex items-center gap-2 text-[0.75rem] text-rf-muted">
            <Globe className="size-3.5" /> {languageLabel(setup.language)}
            <span className="h-3.5 w-px bg-rf-line-strong" />
            <Braces className="size-3.5" /> {filled}/{variables.length}
          </span>
        )}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={ease.soft}>
            <div className="rf-scroll max-h-[16.25rem] overflow-y-auto px-3 pb-3">
              <p className="mb-1.5 mt-1 flex items-center gap-1.5 px-0.5 text-[0.8125rem] text-rf-ink-2">
                Initial language <Info className="size-3.5 text-rf-muted" />
              </p>
              <Select
                label="Initial language"
                value={setup.language}
                options={STUDIO_LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                onChange={(language) => onSetup({ ...setup, language })}
              />
              <p className="mb-1 mt-4 flex items-center justify-between text-[0.8125rem] text-rf-ink-2">
                Agent variables <span className="text-[0.7188rem] text-rf-muted">{filled}/{variables.length} set</span>
              </p>
              {variables.map((v) => (
                <div key={v.id} className="mt-3">
                  <label htmlFor={`setup-${v.id}`} className="mb-1.5 block px-0.5 text-[0.8125rem] text-rf-ink-2">
                    {v.name}
                  </label>
                  <TextInput id={`setup-${v.id}`} value={setup.values[v.id] ?? v.value} onChange={(e) => onSetup({ ...setup, values: { ...setup.values, [v.id]: e.target.value } })} />
                </div>
              ))}
              {variables.length === 0 && <p className="mt-2 text-[0.75rem] text-rf-muted">No input variables yet.</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
