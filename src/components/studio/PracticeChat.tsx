"use client";

import { useEffect, useRef, useState } from "react";

import { SpeakButton } from "@/components/studio/SpeakButton";
import { Conversation, SampleLeadFields, TestPanel, type Line } from "@/components/studio/TestPanel";
import type { AgentConfig } from "@/lib/studio/agent-config";
import { withSampleValues, type SampleLead } from "@/lib/studio/compile";

/**
 * Practice chat: the owner types (or says) what a caller would, and the draft answers in text with
 * the business's knowledge, showing the documents each answer used. It uses unsaved edits and
 * never reaches calls. "Start over" picks up the latest opening line.
 */
export function PracticeChat({
  employeeId,
  agentName,
  config,
  opening,
  business,
  lead,
  draft = "",
  onLead,
  onClose,
}: {
  employeeId: string;
  agentName: string;
  config: AgentConfig;
  opening: string | null;
  business: { name: string; industry: string | null };
  lead: SampleLead;
  // What the caller says first, ready to send: a customer's words from a real call, to try again.
  draft?: string;
  onLead: (lead: SampleLead) => void;
  onClose: () => void;
}) {
  const start = (): Line[] => (opening ? [{ role: "agent", text: withSampleValues(opening, business, lead) }] : []);
  const [lines, setLines] = useState<Line[]>(start);
  const [text, setText] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Why the call ended: the agent hung up, or put it through to a number.
  const [ended, setEnded] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  // A block body: newer browsers return a Promise from scrollIntoView, which React would take for a clean-up.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lines, busy]);

  async function send() {
    const said = text.trim();
    if (!said || busy) return;
    const next: Line[] = [...lines, { role: "caller", text: said }];
    setLines(next);
    setText("");
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, lead, transcript: next.map(({ role, text }) => ({ role, text })) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.reply) {
        setError(data?.errors?.[0]?.message ?? data?.error ?? "The agent didn't answer. Try again.");
        return;
      }
      setLines([...next, { role: "agent", text: data.reply, sources: data.sources }]);
      if (data.transferTo) setEnded(`The agent transferred the call to ${data.transferTo} here. On a real call, that number rings now.`);
      else if (data.endCall) setEnded("The agent ended the call here.");
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    setLines(start());
    setEnded(null);
    setError("");
  }

  return (
    <TestPanel title="Chat with it" hint="Uses your unsaved changes. You play the caller; nothing reaches real calls." onClose={onClose}>
      <SampleLeadFields lead={lead} onChange={onLead} />
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {lines.length ? null : <p className="mb-3 text-center text-xs text-muted">The agent has no opening line, so you speak first.</p>}
        <Conversation lines={lines} agentName={agentName} note={busy ? `${agentName} is typing…` : ended} />
        <div ref={bottom} />
      </div>
      <div className="space-y-2 border-t border-border px-4 py-3">
        {error ? <p className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
        <div className="flex items-end gap-2">
          <textarea
            aria-label="What you say"
            value={text}
            rows={2}
            maxLength={1000}
            placeholder={ended ? "Start over to talk again" : "Type what the caller says…"}
            disabled={!!ended}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            className="min-w-0 flex-1 resize-none rounded-[22px] border border-border bg-background px-4 py-2.5 text-sm text-ink outline-hidden transition focus:border-accent"
          />
          <button
            type="button"
            onClick={send}
            disabled={busy || !!ended || !text.trim()}
            className="rounded-full bg-accent px-[18px] py-2.5 text-sm font-semibold text-surface transition hover:opacity-90 disabled:opacity-35"
          >
            Send
          </button>
        </div>
        <div className="flex items-center justify-between">
          <SpeakButton language={config.languages.main} onText={(said) => setText((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}${said}`.slice(0, 1000))} />
          <button type="button" onClick={restart} className="text-xs font-semibold text-muted hover:text-ink">
            Start over
          </button>
        </div>
      </div>
    </TestPanel>
  );
}
