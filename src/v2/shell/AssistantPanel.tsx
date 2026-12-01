"use client";

import { ArrowUp, Copy, History, Plus, Sparkles, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { ease } from "../motion";
import { IconButton } from "../ui/Button";

type Message = { id: number; role: "user" | "assistant"; text: string; pending?: boolean };

const WIDTH = "21.25rem";

// Preview only: canned replies until the assistant is wired to a model.
const REPLY =
  "On it. Tell me who your agent calls and what a good call ends with — a booked visit, a callback, a payment — and I'll draft the greeting, the call flow and the questions it should ask.";

/** "Ask AI": a chat that slides in from the right, beside the page. */
export function AssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    const id = Date.now();
    setDraft("");
    setMessages((m) => [...m, { id, role: "user", text }, { id: id + 1, role: "assistant", text: "", pending: true }]);
    timer.current = window.setTimeout(() => {
      setMessages((m) => m.map((msg) => (msg.id === id + 1 ? { ...msg, text: REPLY, pending: false } : msg)));
    }, 1100);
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
          className="h-full shrink-0 overflow-hidden border-l border-rf-line bg-rf-panel"
        >
          <div className="flex h-full flex-col" style={{ width: WIDTH }}>
            <div className="flex h-12 items-center gap-1 px-3">
              <Sparkles className="size-4 text-rf-brand" />
              <span className="ml-1 flex-1 text-[0.8438rem] font-medium">Ask AI</span>
              <button type="button" onClick={() => setMessages([])} className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[0.75rem] text-rf-muted hover:bg-rf-pill hover:text-rf-ink">
                <Plus className="size-3.5" /> New chat
              </button>
              <IconButton label="History" className="size-7">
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
                  <p className="mx-auto mt-1 max-w-[14.375rem] text-[0.7813rem] text-rf-muted">Build an agent, fix a script, or ask why a call went wrong.</p>
                </div>
              )}
              {messages.map((m) =>
                m.role === "user" ? (
                  <motion.p key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="ml-auto w-fit max-w-[85%] rounded-2xl bg-rf-pill px-3 py-2 text-[0.7813rem]">
                    {m.text}
                  </motion.p>
                ) : (
                  <motion.div key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[0.7813rem] leading-relaxed text-rf-ink-2">
                    {m.pending ? (
                      <span className="inline-flex items-center gap-2 text-rf-muted">
                        <span className="size-3 animate-rf-shimmer rounded-sm bg-rf-brand/40" /> Thinking…
                      </span>
                    ) : (
                      <>
                        <p>{m.text}</p>
                        <div className="mt-2 flex gap-1 text-rf-subtle">
                          <button type="button" aria-label="Copy" className="rounded p-1 hover:bg-rf-pill hover:text-rf-ink" onClick={() => navigator.clipboard?.writeText(m.text)}>
                            <Copy className="size-3.5" />
                          </button>
                          <button type="button" aria-label="Good answer" className="rounded p-1 hover:bg-rf-pill hover:text-rf-ink">
                            <ThumbsUp className="size-3.5" />
                          </button>
                          <button type="button" aria-label="Bad answer" className="rounded p-1 hover:bg-rf-pill hover:text-rf-ink">
                            <ThumbsDown className="size-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </motion.div>
                ),
              )}
            </div>
            <form
              className="m-3 rounded-2xl border border-rf-line bg-rf-card p-2"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={2}
                placeholder="Ask a follow-up…"
                aria-label="Message"
                className="w-full resize-none bg-transparent px-1 text-[0.7813rem] outline-none placeholder:text-rf-subtle"
              />
              <div className="flex justify-end">
                <button type="submit" aria-label="Send" disabled={!draft.trim()} className="flex size-7 items-center justify-center rounded-full bg-rf-ink text-white transition-opacity disabled:opacity-30">
                  <ArrowUp className="size-3.5" />
                </button>
              </div>
            </form>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
