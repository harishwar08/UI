"use client";

import { Braces, Languages, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";

import { PICKER_VARIABLES, variableTrigger } from "@/lib/studio/variables";

import { ease } from "../../motion";
import { Button } from "../../ui/Button";
import { useToast } from "../../ui/Toast";
import type { AgentDraft } from "./useAgentDraft";

const LABEL = "text-[0.875rem] text-rf-ink-2 underline decoration-rf-line-strong decoration-dotted decoration-[0.0938rem] underline-offset-[0.3125rem]";
const BARE = "w-full resize-none bg-transparent outline-none [field-sizing:content] placeholder:text-rf-subtle";

function Translations() {
  const toast = useToast();
  return (
    <Button variant="secondary" size="sm" onClick={() => toast("Translations are made when you publish", "info")} icon={<Languages className="size-3.5" />}>
      Translations
    </Button>
  );
}

/** The prompt box: "@" opens the variables the agent can mention, as in the reference. */
function PromptBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<{ length: number; query: string } | null>(null);
  const matches = query ? PICKER_VARIABLES.filter((v) => v.name.includes(query.query.toLowerCase())) : [];

  const pick = (name: string) => {
    const el = area.current;
    if (!el || !query) return;
    const at = el.selectionStart;
    const next = `${value.slice(0, at - query.length)}{{${name}}}${value.slice(at)}`;
    onChange(next);
    setQuery(null);
    requestAnimationFrame(() => el.focus());
  };

  return (
    <div className="relative">
      <textarea
        ref={area}
        aria-label="Instructions"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setQuery(variableTrigger(e.target.value.slice(0, e.target.selectionStart)));
        }}
        onBlur={() => window.setTimeout(() => setQuery(null), 120)}
        placeholder="Write the agent prompt. Type / for commands, @ to mention variables or tools."
        className={`${BARE} min-h-[20rem] text-[0.9375rem] leading-[1.7] text-rf-ink`}
      />
      <AnimatePresence>
        {query && matches.length > 0 && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.fast} className="absolute left-0 top-8 z-20 w-[18.75rem] rounded-xl border border-rf-line bg-rf-card p-1 shadow-rf-pop">
            <p className="px-2.5 pb-1 pt-1 text-[0.7188rem] text-rf-muted">Variables</p>
            {matches.map((v) => (
              <button key={v.name} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(v.name)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-rf-tile-hover">
                <Braces className="size-3.5 text-rf-muted" />
                <span className="text-[0.7813rem] font-medium">{v.name}</span>
                <span className="truncate text-[0.7188rem] text-rf-muted">{v.label}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Instructions: the greeting the agent opens with, and its prompt. */
export function InstructionsTab({ draft, onReview }: { draft: AgentDraft; onReview: () => void }) {
  const { script } = draft.config;
  const setScript = (patch: Partial<typeof script>) => draft.update((c) => ({ ...c, script: { ...c.script, ...patch } }));

  return (
    <div className="relative mx-auto w-full max-w-[43.75rem] pb-6">
      <h3 className={LABEL}>Greeting</h3>
      <div className="mt-3 flex items-start gap-6">
        <textarea
          aria-label="Greeting"
          value={script.welcome}
          maxLength={1000}
          rows={1}
          onChange={(e) => setScript({ welcome: e.target.value, welcomeMode: e.target.value ? "say" : script.welcomeMode })}
          placeholder="What the agent says when the call connects"
          className={`${BARE} min-w-0 flex-1 text-[0.9375rem] leading-[1.6] text-rf-ink`}
        />
        <Translations />
      </div>
      <h3 className={`${LABEL} mt-8`}>Instructions</h3>
      <div className="mt-3">
        <PromptBox value={script.flow} onChange={(flow) => setScript({ flow })} />
      </div>
      <div className="pointer-events-none sticky bottom-6 flex justify-center">
        <Button variant="outline" onClick={onReview} className="pointer-events-auto shadow-rf-pop" icon={<Sparkles className="size-3.5 text-rf-brand" />}>
          Review agent
        </Button>
      </div>
    </div>
  );
}
