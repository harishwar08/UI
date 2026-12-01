"use client";

import { ArrowUp, Flag, History, Plus, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { ease } from "../../motion";
import { IconButton } from "../../ui/Button";
import { useToast } from "../../ui/Toast";
import type { AgentDraft } from "./useAgentDraft";

const WIDTH = "23.75rem";

type Message = { id: number; role: "user" | "assistant"; text: string; pending?: boolean };

const FALLBACK = "I couldn't change the instructions just now. Try rephrasing what you'd like, or edit the Instructions tab directly.";

function Thinking() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  return <p className="animate-rf-shimmer text-[0.7813rem] text-rf-muted">Thinking · {seconds}s</p>;
}

/**
 * The editor's "Ask AI" panel. Each request goes to the Studio's script reviser and the revised
 * greeting and instructions land straight in the draft.
 */
export function AskPanel({ open, onClose, draft, initialPrompt }: { open: boolean; onClose: () => void; draft: AgentDraft; initialPrompt: string | null }) {
  const toast = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [chat, setChat] = useState(1);
  const sessionId = `${draft.view.employeeId.slice(0, 8)}-${chat}`;
  const list = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const ask = useCallback(async (instruction: string) => {
    const id = Date.now();
    setMessages((m) => [...m, { id, role: "user", text: instruction }, { id: id + 1, role: "assistant", text: "", pending: true }]);
    let reply = FALLBACK;
    try {
      const current = latest.current;
      const res = await fetch("/api/studio/ai/revise-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent: current.view.employeeId, config: current.config, instruction }),
      });
      const data = (await res.json().catch(() => null)) as { script?: AgentDraftScript; error?: string } | null;
      if (res.ok && data?.script) {
        const script = data.script;
        current.update((c) => ({ ...c, script }));
        reply = "Done. I've updated the greeting and instructions — have a look in the Instructions tab, then test the agent.";
      } else if (data?.error) {
        reply = data.error;
      }
    } catch {
      reply = FALLBACK;
    }
    setMessages((m) => m.map((msg) => (msg.id === id + 1 ? { ...msg, text: reply, pending: false } : msg)));
  }, []);

  useEffect(() => {
    if (!open || !initialPrompt || sentInitial.current) return;
    sentInitial.current = true;
    void ask(initialPrompt);
  }, [open, initialPrompt, ask]);

  const pending = messages.some((m) => m.pending);
  const send = () => {
    const said = text.trim();
    if (!said || pending) return;
    setText("");
    void ask(said);
  };

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          aria-label="Ask AI"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: WIDTH, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={ease.soft}
          className="h-full shrink-0 overflow-hidden border-l border-rf-line"
        >
          <div className="flex h-full flex-col" style={{ width: WIDTH }}>
            <div className="flex h-12 items-center gap-1 px-3">
              <Sparkles className="size-4 text-rf-brand" />
              <span className="ml-1 flex-1 text-[0.875rem] font-medium">Ask AI</span>
              <button
                type="button"
                onClick={() => (setMessages([]), setChat((c) => c + 1))}
                className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[0.75rem] text-rf-muted hover:bg-rf-pill hover:text-rf-ink"
              >
                <Plus className="size-3.5" /> New chat
              </button>
              <IconButton label="History" className="size-7" onClick={() => toast("No earlier chats", "info")}>
                <History className="size-3.5" />
              </IconButton>
              <IconButton label="Close" onClick={onClose} className="size-7">
                <X className="size-4" />
              </IconButton>
            </div>
            <div ref={list} className="rf-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3">
              {messages.length === 0 && (
                <div className="pt-16 text-center">
                  <Sparkles className="mx-auto size-6 text-rf-brand" />
                  <p className="mt-3 text-[0.8438rem] font-medium">How can I help?</p>
                  <p className="mx-auto mt-1 max-w-[15rem] text-[0.7813rem] text-rf-muted">Ask for a change to this agent and I&apos;ll make it in the draft.</p>
                </div>
              )}
              {messages.map((m) =>
                m.role === "user" ? (
                  <motion.p key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={ease.soft} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-rf-pill px-3 py-2 text-[0.8125rem]">
                    {m.text}
                  </motion.p>
                ) : m.pending ? (
                  <Thinking key={m.id} />
                ) : (
                  <motion.p key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={ease.soft} className="text-[0.8125rem] leading-relaxed text-rf-ink-2">
                    {m.text}
                  </motion.p>
                ),
              )}
            </div>
            <div className="px-3 pb-2">
              <div className="rounded-2xl border border-rf-line bg-rf-card p-2.5 focus-within:border-rf-line-strong">
                <textarea
                  aria-label="Ask a follow-up"
                  rows={2}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder="Ask a follow-up..."
                  className="w-full resize-none bg-transparent px-1 text-[0.8125rem] outline-none placeholder:text-rf-subtle"
                />
                <div className="flex justify-end">
                  <button type="button" aria-label="Send" disabled={!text.trim() || pending} onClick={send} className="flex size-8 items-center justify-center rounded-full bg-rf-ink text-white transition-opacity disabled:opacity-35">
                    <ArrowUp className="size-4" />
                  </button>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between px-1 text-[0.7188rem] text-rf-muted">
                <button type="button" onClick={() => toast("Thanks — we'll look into it", "success")} className="inline-flex items-center gap-1 hover:text-rf-ink">
                  <Flag className="size-3" /> Report an issue
                </button>
                <span>Session ID: {sessionId}</span>
              </div>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

type AgentDraftScript = AgentDraft["config"]["script"];
