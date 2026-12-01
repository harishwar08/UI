"use client";

import { ArrowUp, MessageCircle, RotateCcw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { AgentConfig } from "@/lib/studio/agent-config";

import { ease } from "../../../motion";
import { IconButton } from "../../../ui/Button";

type Line = { id: number; role: "agent" | "caller"; text: string };

const MAX_LINE = 1000;

/** "Chat": type as the caller; the agent answers with the current draft through the Studio's chat. */
export function ChatMode({ employeeId, config }: { employeeId: string; config: AgentConfig }) {
  const opening = (): Line[] => (config.script.welcome && config.script.welcomeMode === "say" ? [{ id: 0, role: "agent", text: config.script.welcome }] : []);
  const [lines, setLines] = useState<Line[]>(opening);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [lines, busy]);

  const send = async () => {
    const said = text.trim();
    if (!said || busy) return;
    const next: Line[] = [...lines, { id: Date.now(), role: "caller", text: said }];
    setLines(next);
    setText("");
    setBusy(true);
    setNote("");
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, transcript: next.map(({ role, text }) => ({ role, text })) }),
      });
      const data = (await res.json().catch(() => null)) as { reply?: string; error?: string; errors?: { message: string }[]; endCall?: boolean; transferTo?: string } | null;
      if (!res.ok || !data?.reply) {
        setNote(data?.errors?.[0]?.message ?? data?.error ?? "The agent didn't answer. Try again.");
        return;
      }
      setLines((l) => [...l, { id: Date.now() + 1, role: "agent", text: data.reply ?? "" }]);
      if (data.transferTo) setNote(`The agent transferred the call to ${data.transferTo}.`);
      else if (data.endCall) setNote("The agent ended the call.");
    } catch {
      setNote("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div ref={list} className="rf-scroll min-h-0 flex-1 space-y-2 overflow-y-auto pb-3">
        {lines.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <span className="flex size-[4.5rem] items-center justify-center rounded-2xl bg-rf-brand-soft">
              <MessageCircle className="size-8 text-rf-brand" />
            </span>
            <p className="text-[0.875rem] text-rf-ink-2">Send a message to test the agent</p>
          </div>
        )}
        <AnimatePresence initial={false}>
          {lines.map((l) => (
            <motion.p
              key={l.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={ease.soft}
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[0.8125rem] leading-relaxed ${l.role === "agent" ? "bg-rf-tile text-rf-ink" : "ml-auto bg-rf-pill text-rf-ink"}`}
            >
              {l.text}
            </motion.p>
          ))}
        </AnimatePresence>
        {busy && <p className="animate-rf-shimmer text-[0.7813rem] text-rf-muted">{config.identity.name} is typing…</p>}
        {note && <p className="text-center text-[0.75rem] text-rf-muted">{note}</p>}
      </div>
      <div className="rounded-2xl border border-rf-line bg-rf-card p-2.5 focus-within:border-rf-line-strong">
        <textarea
          aria-label="Your message"
          rows={2}
          value={text}
          maxLength={MAX_LINE}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder="Type a message…"
          className="w-full resize-none bg-transparent px-1 text-[0.8125rem] outline-none placeholder:text-rf-subtle"
        />
        <div className="flex items-center justify-between">
          <IconButton label="Start over" className="size-7" onClick={() => (setLines(opening()), setNote(""))}>
            <RotateCcw className="size-3.5" />
          </IconButton>
          <button type="button" aria-label="Send" disabled={!text.trim() || busy} onClick={() => void send()} className="flex size-8 items-center justify-center rounded-full bg-rf-ink text-white transition-opacity disabled:opacity-35">
            <ArrowUp className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
