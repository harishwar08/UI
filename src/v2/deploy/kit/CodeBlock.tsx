"use client";

import { Check, Copy } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { PillTabs } from "../../ui/PillTabs";

export type Snippet = { lang: string; label: string; code: string };

/** Copies text and flips the icon to a tick for a moment. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1400);
        });
      }}
      className="inline-flex size-7 items-center justify-center rounded-full text-rf-muted transition-colors hover:bg-rf-pill hover:text-rf-ink"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={done ? "done" : "copy"} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: 0.12 }}>
          {done ? <Check className="size-3.5 text-rf-good" /> : <Copy className="size-3.5" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/** Code in a warm grey well, with language tabs and a copy button. */
export function CodeBlock({ snippets }: { snippets: Snippet[] }) {
  const [lang, setLang] = useState(snippets[0]?.lang ?? "");
  const current = snippets.find((s) => s.lang === lang) ?? snippets[0];
  if (!current) return null;
  return (
    <div className="overflow-hidden rounded-2xl border border-rf-line bg-rf-tile">
      <div className="flex items-center justify-between gap-2 border-b border-rf-line px-2 py-1.5">
        {snippets.length > 1 ? <PillTabs tabs={snippets.map((s) => ({ value: s.lang, label: s.label }))} value={current.lang} onChange={setLang} /> : <span className="px-2 text-[0.75rem] text-rf-muted">{current.label}</span>}
        <CopyButton text={current.code} />
      </div>
      <pre className="rf-scroll overflow-x-auto px-4 py-3 font-mono text-[0.75rem] leading-[1.65] text-rf-ink-2">
        <code>{current.code}</code>
      </pre>
    </div>
  );
}
