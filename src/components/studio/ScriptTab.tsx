"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { FieldIssues, Section, SmallButton, TextArea, Toggle, input } from "@/components/studio/fields";
import { PasteScript, WorthChecking, type PasteDraft } from "@/components/studio/PasteScript";
import { VariableField } from "@/components/studio/VariableField";
import {
  LIMITS,
  STRICTNESS_LABELS,
  WELCOME_MODES,
  sanitizeAgentConfig,
  type AgentConfig,
  type Strictness,
  type WelcomeMode,
} from "@/lib/studio/agent-config";
import type { CompileIssue } from "@/lib/studio/compile";

type Script = AgentConfig["script"];

const OPENING_CHOICES: Record<WelcomeMode, { label: string; hint: string; field: string; placeholder: string }> = {
  say: {
    label: "Say these words",
    hint: "The agent says your line exactly as written, the moment the call connects.",
    field: "Opening line",
    placeholder: "Hello {{lead_name}}, this is Priya from …",
  },
  instruct: {
    label: "Follow an instruction",
    hint: "Tell the agent how to open. It isn't read out: the agent words its own opening on each call.",
    field: "How to open the call",
    placeholder: 'Greet by the time of day, say the caller\'s name ({{lead_name}}) with "garu", and say you are Priya from …',
  },
  skip: {
    label: "Skip the opening line",
    hint: "The agent says nothing first and waits for the caller to speak. What you wrote is kept for later.",
    field: "",
    placeholder: "",
  },
};

// The paste box outlives the tab: the editor unmounts the Conversation tab when the owner opens
// another, and the AI's answer can still be on its way. Per agent, for as long as the page is open.
const kept = new Map<string, unknown>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const NO_DRAFT: PasteDraft = { text: "", imported: null };
type PasteNotes = { notes: string[]; script: Script | null };
const NO_NOTES: PasteNotes = { notes: [], script: null };

/** The same script once saved: the server stores it cleaned, as a new object. */
function sameScript(a: Script, b: Script): boolean {
  return a === b || JSON.stringify(sanitizeAgentConfig({ script: a }).script) === JSON.stringify(sanitizeAgentConfig({ script: b }).script);
}

/** State kept in `kept` under `key`. `initial` must be the same value every render. */
function useKept<T>(key: string, initial: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => (kept.has(key) ? (kept.get(key) as T) : initial),
    () => initial
  );
  const set = useCallback(
    (next: T) => {
      kept.set(key, next);
      listeners.forEach((listener) => listener());
    },
    [key]
  );
  return [value, set];
}

export function ScriptTab({
  employeeId,
  config,
  issues,
  onChange,
}: {
  employeeId: string;
  config: AgentConfig;
  issues: CompileIssue[];
  onChange: (script: Script) => void;
}) {
  const script = config.script;
  const [pasting, setPasting] = useKept(`${employeeId} pasting`, false);
  // Kept here so closing the paste box loses neither what was pasted nor the AI's split of it.
  const [paste, setPaste] = useKept(`${employeeId} paste`, NO_DRAFT);
  const [reading, setReading] = useKept(`${employeeId} reading`, false);
  // What the paste changed, left in view after replacing so the owner can act on it, with the
  // script it's about. Edits here carry it along; "Undo changes" or a version put back is another
  // script, and the notes don't show for it.
  const [pasteNotes, setPasteNotes] = useKept(`${employeeId} notes`, NO_NOTES);
  const notesShown = useMemo(() => pasteNotes.notes.length > 0 && !!pasteNotes.script && sameScript(pasteNotes.script, script), [pasteNotes, script]);
  const [note, setNote] = useState<string | null>(null);
  // Replacing or putting the notes away removes the button that was pressed, so the cursor moves here.
  const status = useRef<HTMLParagraphElement>(null);
  const notesBox = useRef<HTMLDivElement>(null);
  const change = (next: Script) => {
    onChange(next);
    if (notesShown) setPasteNotes({ ...pasteNotes, script: next });
  };
  const set = <K extends keyof Script>(key: K, value: Script[K]) => change({ ...script, [key]: value });
  const about = (field: string) => issues.filter((i) => i.field === field);

  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify({ script }, null, 2));
      setNote("Script copied. Paste it into another agent's Conversation section.");
    } catch {
      setNote("Your browser didn't allow copying. Try again, or use another browser.");
    }
  }

  function replace(next: Script, notes: string[]) {
    onChange(next);
    setPasting(false);
    setPaste(NO_DRAFT);
    setPasteNotes({ notes, script: next });
    setNote("Script replaced. Save the draft to keep it.");
    requestAnimationFrame(() => (notes.length ? notesBox : status).current?.focus());
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <SmallButton onClick={copy}>Copy script</SmallButton>
          <SmallButton
            disabled={reading}
            onClick={() => {
              setPasting(!pasting);
              setNote(null);
            }}
          >
            {pasting ? "Cancel paste" : "Paste a script"}
          </SmallButton>
        </div>
        {pasting ? (
          <PasteScript employeeId={employeeId} config={config} draft={paste} onDraft={setPaste} busy={reading} onBusy={setReading} onReplace={replace} />
        ) : null}
        <p ref={status} tabIndex={-1} role="status" className="text-right text-xs text-muted outline-none">
          {note}
        </p>
        {notesShown && !pasting ? (
          <WorthChecking
            ref={notesBox}
            notes={pasteNotes.notes}
            onDone={() => {
              setPasteNotes(NO_NOTES);
              requestAnimationFrame(() => status.current?.focus());
            }}
          />
        ) : null}
      </div>

      <Section title="Opening line" hint="What happens first when the call connects.">
        <div className="grid gap-2" role="radiogroup" aria-label="How the call opens">
          {WELCOME_MODES.map((mode) => (
            <label
              key={mode}
              className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 text-sm ${
                script.welcomeMode === mode ? "border-accent bg-background text-ink" : "border-border text-foreground"
              }`}
            >
              <input type="radio" name="welcomeMode" className="mt-1" checked={script.welcomeMode === mode} onChange={() => set("welcomeMode", mode)} />
              <span>
                <span className="font-semibold">{OPENING_CHOICES[mode].label}</span>
                <span className="block text-muted">{OPENING_CHOICES[mode].hint}</span>
              </span>
            </label>
          ))}
        </div>
        {script.welcomeMode === "skip" ? null : (
          <VariableField
            label={OPENING_CHOICES[script.welcomeMode].field}
            value={script.welcome}
            max={LIMITS.welcome}
            onChange={(welcome) => set("welcome", welcome)}
            placeholder={OPENING_CHOICES[script.welcomeMode].placeholder}
          />
        )}
        <FieldIssues issues={about("script.welcome")} />
      </Section>

      <Section title="How closely to follow the script">
        <div className="grid gap-2">
          {([1, 2, 3, 4, 5] as Strictness[]).map((level) => (
            <label
              key={level}
              className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${
                script.strictness === level ? "border-accent bg-background text-ink" : "border-border text-foreground"
              }`}
            >
              <input type="radio" name="strictness" checked={script.strictness === level} onChange={() => set("strictness", level)} />
              <span className="font-semibold">{level}</span>
              <span>{STRICTNESS_LABELS[level]}</span>
            </label>
          ))}
        </div>
      </Section>

      <Section title="Agent behaviour" hint="How the agent talks and behaves on every call: its tone, its manners, and what it must or mustn't do.">
        <VariableField
          label="Agent behaviour"
          value={script.behaviour}
          max={LIMITS.behaviour}
          rows={8}
          placeholder={
            "Be warm, polite and brief. Ask one question at a time.\nAddress the caller with \"garu\".\nNever talk about prices on the call: the team shares them on WhatsApp."
          }
          onChange={(behaviour) => set("behaviour", behaviour)}
        />
        <FieldIssues issues={about("script.behaviour")} />
      </Section>

      <Section title="Call flow" hint="The call from start to finish, in order. Write lines in quotes when you want them said a certain way.">
        <VariableField
          label="Call flow"
          value={script.flow}
          max={LIMITS.flow}
          rows={16}
          placeholder={
            "1. Say who you are and where you're calling from.\n2. Remind them of their enquiry ({{lead_enquiry}}) and ask if they're still looking.\n   If they aren't, thank them and end the call.\n3. Ask where the property is.\n4. Offer a free site visit and agree a day and time."
          }
          onChange={(flow) => set("flow", flow)}
        />
        <FieldIssues issues={about("script.flow")} />
      </Section>

      <Section title="Questions people ask" hint="Short answers the agent gives when asked.">
        <div className="space-y-3">
          {script.faqs.map((faq, index) => (
            <div key={index} className="grid gap-2 rounded-xl border border-border bg-surface p-3">
              <input
                aria-label="Question"
                value={faq.question}
                placeholder="Question"
                maxLength={LIMITS.faqQuestion}
                onChange={(e) => set("faqs", script.faqs.map((f, i) => (i === index ? { ...f, question: e.target.value } : f)))}
                className={input}
              />
              <textarea
                aria-label="Answer"
                value={faq.answer}
                placeholder="Answer"
                rows={2}
                maxLength={LIMITS.faqAnswer}
                onChange={(e) => set("faqs", script.faqs.map((f, i) => (i === index ? { ...f, answer: e.target.value } : f)))}
                className={`${input} resize-y`}
              />
              <div className="text-right">
                <SmallButton onClick={() => set("faqs", script.faqs.filter((_, i) => i !== index))}>Remove</SmallButton>
              </div>
            </div>
          ))}
        </div>
        {script.faqs.length < LIMITS.faqs ? (
          <SmallButton onClick={() => set("faqs", [...script.faqs, { question: "", answer: "" }])}>+ Add question</SmallButton>
        ) : null}
        <p className="text-xs text-muted">A question needs both a question and an answer to be saved.</p>
        <FieldIssues issues={about("script.faqs")} />
      </Section>

      <Section title="Ending the call">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface p-3 text-sm">
          <span>End the call when the caller says goodbye, has what they need, or asks not to be called.</span>
          <Toggle checked={script.builtInEndRule} onChange={(v) => set("builtInEndRule", v)} label="Built-in end rule" />
        </div>
        <TextArea
          label="Your own end rules, one per line"
          value={script.endRules.join("\n")}
          max={LIMITS.endRules * LIMITS.endRule}
          rows={3}
          placeholder="One rule per line, e.g. If they ask for a callback, agree a time, then end the call."
          onChange={(text) => set("endRules", text.split("\n"))}
        />
        <FieldIssues issues={about("script.endRules")} />
      </Section>
    </div>
  );
}
