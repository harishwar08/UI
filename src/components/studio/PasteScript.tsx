"use client";

import { useEffect, useMemo, useRef } from "react";

import { SmallButton, input } from "@/components/studio/fields";
import { AI_LIMITS, scriptFromPaste, type AgentConfig } from "@/lib/studio/agent-config";

type Script = AgentConfig["script"];

/**
 * What was pasted and, once read, the AI's split of it, or why it couldn't be read. Kept in
 * ScriptTab, so closing the box or opening another tab loses none of them.
 */
export type PasteDraft = { text: string; imported: { script: Script; notes: string[] } | null; problem?: string | null };

/**
 * "Paste a script" on the Conversation tab. A script copied from another agent here goes straight
 * in. Any other text, such as a script from a document, WhatsApp or another platform, is split by
 * AI into the opening line, call flow, questions and end rules in the owner's own words, and shown for
 * checking before it replaces anything.
 */
export function PasteScript({
  employeeId,
  config,
  draft,
  onDraft,
  busy,
  onBusy,
  onReplace,
}: {
  employeeId: string;
  config: AgentConfig;
  draft: PasteDraft;
  onDraft: (draft: PasteDraft) => void;
  /** While the AI reads. Kept in ScriptTab, so the box isn't closed on an answer still to come, nor read twice. */
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onReplace: (script: Script, notes: string[]) => void;
}) {
  const { text, imported, problem } = draft;
  const heading = useRef<HTMLParagraphElement>(null);

  const copied = useMemo(() => scriptFromPaste(text), [text]);
  const length = text.trim().length;
  const tooLong = !copied && length > AI_LIMITS.pastedScript;

  // Keyboard and screen-reader users land on the result, not at the top of the page.
  useEffect(() => {
    if (imported) heading.current?.focus();
  }, [imported]);

  async function read() {
    if (copied) {
      onReplace(copied, []);
      return;
    }
    // The answer can come after the owner has opened another tab, so what it says goes in the draft.
    onDraft({ text, imported: null, problem: null });
    onBusy(true);
    try {
      const res = await fetch("/api/studio/ai/import-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent: employeeId, config, text }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.script) {
        onDraft({ text, imported: null, problem: data?.error ?? "Couldn't read the script. Try again." });
        return;
      }
      onDraft({ text, imported: { script: data.script, notes: Array.isArray(data.notes) ? data.notes : [] } });
    } catch {
      onDraft({ text, imported: null, problem: "Could not reach the server. Try again." });
    } finally {
      onBusy(false);
    }
  }

  function replace() {
    if (!imported) return;
    // How closely to follow the script and the built-in end rule are the owner's settings, not the paste's.
    onReplace({ ...imported.script, strictness: config.script.strictness, builtInEndRule: config.script.builtInEndRule }, imported.notes);
  }

  if (imported) {
    const { script, notes } = imported;
    return (
      <div className="space-y-3 rounded-xl border border-border bg-background p-4">
        <div>
          <p ref={heading} tabIndex={-1} className="text-sm font-semibold text-ink outline-none">
            Your script, sorted into the Conversation sections
          </p>
          <p className="text-xs text-muted">Check it. Replacing swaps this agent&apos;s opening line, call flow, questions and end rules for these. The agent behaviour box stays as it is.</p>
        </div>

        {notes.length ? <WorthChecking notes={notes} /> : null}

        <div
          role="region"
          tabIndex={0}
          aria-label="The script as it will be"
          className="max-h-[28rem] space-y-4 overflow-y-auto break-words rounded-lg border border-border bg-surface p-3 text-sm focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Part title="Opening line">
            {script.welcome ? (
              <p className="whitespace-pre-wrap text-foreground">{script.welcome}</p>
            ) : (
              <p className="text-muted">None, so the agent waits for the caller to speak first.</p>
            )}
          </Part>
          <Part title="Call flow">
            <p className="whitespace-pre-wrap text-xs text-foreground">{script.flow}</p>
          </Part>
          {script.faqs.length ? (
            <Part title="Questions people ask">
              <ul className="space-y-2 text-xs">
                {script.faqs.map((faq, i) => (
                  <li key={i}>
                    <p className="font-semibold text-ink">{faq.question}</p>
                    <p className="whitespace-pre-wrap text-foreground">{faq.answer}</p>
                  </li>
                ))}
              </ul>
            </Part>
          ) : null}
          {script.endRules.length ? (
            <Part title="Ending the call">
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-foreground">
                {script.endRules.map((rule, i) => (
                  <li key={i}>{rule}</li>
                ))}
              </ul>
            </Part>
          ) : null}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <SmallButton onClick={() => onDraft({ text, imported: null })}>Back to the text</SmallButton>
          <SmallButton onClick={replace}>Replace script</SmallButton>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-border bg-background p-3">
      <label htmlFor="paste-script" className="text-sm font-semibold text-ink">
        Paste your script
      </label>
      <textarea
        id="paste-script"
        // Opening the box, or coming back from the preview, puts the cursor in it.
        autoFocus
        value={text}
        rows={8}
        readOnly={busy}
        aria-describedby="paste-script-hint"
        placeholder="The opening line, how the call goes, questions callers ask and when to end the call. From a document, WhatsApp, another platform, or another agent here."
        onChange={(e) => onDraft({ text: e.target.value, imported: null })}
        className={`${input} resize-y bg-surface`}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="paste-script-hint" className={`text-xs ${tooLong ? "text-danger" : "text-muted"}`}>
          {copied
            ? "A script copied from another agent here. It goes in as it is."
            : tooLong
              ? `${length.toLocaleString("en-IN")} / ${AI_LIMITS.pastedScript.toLocaleString("en-IN")}: too long to read in one go. Paste the main part, then add the rest by hand.`
              : `AI sorts it into the opening line, call flow, questions and end rules, and keeps your words. You check it before anything changes. ${length.toLocaleString("en-IN")} / ${AI_LIMITS.pastedScript.toLocaleString("en-IN")}`}
        </p>
        <SmallButton onClick={read} disabled={busy || !length || tooLong}>
          {copied ? "Replace script" : busy ? "Reading your script…" : "Read my script"}
        </SmallButton>
      </div>
      {/* Always there, so screen readers announce the text when it appears. */}
      <p role="status" className="text-xs text-muted">
        {busy ? "Reading your script. This can take up to two minutes for a long one." : ""}
      </p>
      {problem ? (
        <p role="alert" className="text-xs text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/** The notes on what the AI or the fitting changed, shown with the preview and after replacing. */
export function WorthChecking({ notes, onDone, ref }: { notes: string[]; onDone?: () => void; ref?: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} tabIndex={ref ? -1 : undefined} className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 outline-none">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold text-warn">Worth checking</p>
        {onDone ? <SmallButton onClick={onDone}>Done</SmallButton> : null}
      </div>
      <ul className="mt-1 list-disc space-y-0.5 break-words pl-4 text-xs text-foreground">
        {notes.map((note, i) => (
          <li key={i}>{note}</li>
        ))}
      </ul>
    </div>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h4>
      {children}
    </section>
  );
}
