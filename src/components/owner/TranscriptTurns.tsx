"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { CallTranscriptTurn } from "@/lib/database.types";
import { replyLabel, replyTimes } from "@/lib/voice/reply-times";
import {
  hasTranscriptVersions,
  TRANSCRIPT_VIEWS,
  transcriptLanguage,
  turnText,
  viewLabel,
  type TranscriptView,
} from "@/lib/voice/transcript-views";

const STORAGE_KEY = "transcript-view";
// An agent reply this slow (seconds) is one a caller notices, so it's marked.
const SLOW_AGENT_REPLY = 2;
const DEFAULT_VIEW: TranscriptView = "script";

// One choice for every transcript on the page, remembered in this browser.
const listeners = new Set<() => void>();
let chosen: TranscriptView | null = null;

function readView(): TranscriptView {
  if (chosen) return chosen;
  try {
    const stored = localStorage.getItem(STORAGE_KEY) as TranscriptView | null;
    if (stored && TRANSCRIPT_VIEWS.includes(stored)) return stored;
  } catch {
    // Storage blocked: the default applies until the owner picks.
  }
  return DEFAULT_VIEW;
}

function chooseView(view: TranscriptView) {
  chosen = view;
  try {
    localStorage.setItem(STORAGE_KEY, view);
  } catch {
    // Still applies on this page, just not remembered.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The owner's chosen view, the same for every transcript and remembered in this browser. */
export function useTranscriptView(): TranscriptView {
  return useSyncExternalStore(subscribe, readView, () => DEFAULT_VIEW);
}

/** The buttons that switch every transcript between the call's language, English letters and English. */
export function TranscriptViewSwitch({ language }: { language: string }) {
  const view = useTranscriptView();
  return (
    <div role="group" aria-label="Transcript language" className="flex flex-wrap gap-2">
      {TRANSCRIPT_VIEWS.map((option) => {
        const on = option === view;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={on}
            onClick={() => chooseView(option)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              on ? "border-accent bg-accent text-surface" : "border-border text-muted hover:text-ink"
            }`}
          >
            {viewLabel(option, language)}
          </button>
        );
      })}
    </div>
  );
}

/** m:ss from the start of the call, as Cartesia's transcript shows it. */
function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * The call's turns as chat bubbles, readable in the call's language and script, in English
 * letters, or in English. A call held in English reads as it was said, with no switch.
 * Opened before its versions are made (right after the call, or a call from before they
 * existed), the transcript asks for them and reads as said until they arrive.
 */
export function TranscriptTurns({ transcript, callId }: { transcript: CallTranscriptTurn[]; callId?: string }) {
  const stored = useTranscriptView();
  const [made, setMade] = useState<CallTranscriptTurn[] | null>(null);
  const [making, setMaking] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const turns = made ?? transcript;
  const language = transcriptLanguage(turns);
  const view = language ? stored : null;
  const replies = replyTimes(turns);
  const needed = Boolean(callId && language && !hasTranscriptVersions(transcript));

  // Asked once the transcript is open, so closed calls further down the page cost nothing.
  useEffect(() => {
    const details = ref.current?.closest("details");
    if (!needed || !details) return;
    let asked = false;
    const ask = () => {
      if (asked || !details.open) return;
      asked = true;
      setMaking(true);
      fetch(`/api/calls/${callId}/transcript`, { method: "POST" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { transcript?: CallTranscriptTurn[] } | null) => {
          if (data?.transcript) setMade(data.transcript);
        })
        .catch(() => {
          // Reads as said; opening the call again asks again.
        })
        .finally(() => setMaking(false));
    };
    ask();
    details.addEventListener("toggle", ask);
    return () => details.removeEventListener("toggle", ask);
  }, [needed, callId]);

  return (
    <div ref={ref} className="mt-4">
      {language ? (
        <div className="flex flex-wrap items-center gap-2">
          <TranscriptViewSwitch language={language} />
          {making ? (
            <p role="status" className="text-xs text-muted">
              Writing it out in {language}, {viewLabel("latin", language)} and English…
            </p>
          ) : null}
        </div>
      ) : null}

      <ol className="mt-4 space-y-3">
        {turns.map((turn, index) => {
          const agent = turn.role === "agent";
          const reply = replies[index];
          return (
            <li key={index} className={`flex ${agent ? "justify-start" : "justify-end"}`}>
              <div
                className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  agent ? "bg-background text-foreground" : "bg-accent-soft text-ink"
                }`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  {agent ? "Agent" : "Customer"}
                  {typeof turn.at === "number" ? ` · ${clock(turn.at)}` : ""}
                  {reply !== null ? (
                    <span
                      className={`font-medium normal-case tracking-normal ${
                        agent && reply >= SLOW_AGENT_REPLY ? "text-warn" : ""
                      }`}
                    >
                      {` · ${replyLabel(reply)}`}
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 whitespace-pre-wrap">{turnText(turn, view)}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
