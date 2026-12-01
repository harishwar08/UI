"use client";

import { useEffect, useState } from "react";

import { SmallButton, input } from "@/components/studio/fields";
import { KindSwitch, Status, type Message } from "@/components/studio/training-controls";
import type { StudioAgentView } from "@/lib/studio/load";
import type { MomentProblem } from "@/lib/studio/moments";
import type { SuggestionCard } from "@/lib/studio/suggestions";
import { BLANK, TRAINING_LIMITS, type TrainingEntry, type TrainingKind } from "@/lib/studio/training-list";

type Saved = { items?: TrainingEntry[]; view?: StudioAgentView | null };
type Gap = { question: string; count: number; lastAskedAt: string };

const PROBLEMS: Record<MomentProblem, string> = {
  didnt_know: "Didn't know",
  wrong_answer: "Got it wrong",
  dodged: "Avoided the question",
  struggled: "Struggled",
};

// The recording starts a moment before the customer's question, so the owner hears it whole.
const LEAD_IN_SECONDS = 2;

function callDay(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
}

/** The customer's words in the quote (without the English), to try again in practice chat. */
function customerLine(quote: string): string {
  const line = quote.split("\n").find((l) => l.startsWith("Customer: "))?.slice("Customer: ".length) ?? "";
  return line.replace(/ \[[^\]]*\]$/, "").trim();
}

function Suggestion({
  card,
  employeeId,
  onSaved,
  onGone,
  onRetest,
}: {
  card: SuggestionCard;
  employeeId: string;
  onSaved: (data: Saved) => void;
  onGone: (id: string) => void;
  onRetest?: (line: string) => void;
}) {
  const [kind, setKind] = useState<TrainingKind>(card.kind);
  const [text, setText] = useState(card.content);
  const [busy, setBusy] = useState<"accept" | "dismiss" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [listening, setListening] = useState(false);
  const blank = BLANK.test(text);
  const line = customerLine(card.quote);

  async function act(action: "accept" | "dismiss") {
    setBusy(action);
    setMessage(null);
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/suggestions/${card.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "accept" ? { action, kind, text } : { action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setMessage({ kind: "error", text: data?.error ?? "That didn't work. Try again." });
        return;
      }
      if (action === "dismiss") return onGone(card.id);
      setAccepted(true);
      onSaved(data);
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. Try again." });
    } finally {
      setBusy(null);
    }
  }

  if (accepted) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 text-sm">
        <span className="text-ink">
          Added to the training: <span className="text-muted">{text}</span> Callers hear it after you go live.
        </span>
        <span className="flex gap-2">
          {line && onRetest ? <SmallButton onClick={() => onRetest(line)}>Try it in a chat</SmallButton> : null}
          <SmallButton onClick={() => onGone(card.id)}>Done</SmallButton>
        </span>
      </li>
    );
  }

  return (
    <li className="space-y-2 rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">{PROBLEMS[card.problem]}</span>
        <span className="text-muted">Call on {callDay(card.callAt)}</span>
        {card.hasRecording ? (
          <button type="button" onClick={() => setListening((l) => !l)} className="font-semibold text-muted hover:text-ink">
            {listening ? "Hide the recording" : "Play the moment"}
          </button>
        ) : null}
      </div>
      <blockquote className="whitespace-pre-line border-l-2 border-border pl-3 text-sm text-ink">{card.quote}</blockquote>
      {listening ? (
        <audio
          controls
          autoPlay
          preload="none"
          className="w-full"
          src={`/api/calls/${card.attemptId}/recording#t=${Math.max(0, (card.atSeconds ?? 0) - LEAD_IN_SECONDS)}`}
        >
          Your browser can&apos;t play this recording.
        </audio>
      ) : null}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted">Teach it</span>
          <KindSwitch value={kind} onChange={setKind} />
        </div>
        <textarea
          aria-label="The fact or rule to teach"
          value={text}
          rows={2}
          maxLength={TRAINING_LIMITS.content}
          onChange={(e) => setText(e.target.value)}
          className={`${input} resize-y`}
        />
        {blank ? <p className="text-xs text-amber-800 dark:text-amber-300">Replace the part in square brackets with your answer.</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SmallButton onClick={() => act("accept")} disabled={busy !== null || blank || !text.trim()}>
          {busy === "accept" ? "Adding…" : "Add to training"}
        </SmallButton>
        <SmallButton onClick={() => act("dismiss")} disabled={busy !== null}>
          {busy === "dismiss" ? "Dismissing…" : "Dismiss"}
        </SmallButton>
        {line && onRetest ? <SmallButton onClick={() => onRetest(line)}>Try it in a chat</SmallButton> : null}
      </div>
      <Status message={message} />
    </li>
  );
}

/**
 * What the agent's real calls showed: moments it didn't know, got wrong, dodged or struggled,
 * each with a fact or rule to teach, and the questions callers asked that it couldn't answer.
 * Adding one changes the draft, as any training does; callers hear it after a publish.
 */
export function CallSuggestions({
  employeeId,
  reloadKey,
  onSaved,
  onTeach,
  onRetest,
}: {
  employeeId: string;
  reloadKey: number;
  onSaved: (data: Saved) => void;
  // Puts text in the teach box above, for the owner to finish.
  onTeach: (text: string) => void;
  // Opens practice chat with the customer's words ready to send.
  onRetest?: (line: string) => void;
}) {
  const [cards, setCards] = useState<SuggestionCard[] | null>(null);
  const [gaps, setGaps] = useState<Gap[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    fetch(`/api/studio/agents/${employeeId}/suggestions`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (stopped) return;
        setCards(Array.isArray(data?.suggestions) ? data.suggestions : null);
        setGaps(Array.isArray(data?.gaps) ? data.gaps : null);
        setFailed(!Array.isArray(data?.suggestions) || !Array.isArray(data?.gaps));
      })
      .catch(() => !stopped && setFailed(true));
    return () => {
      stopped = true;
    };
  }, [employeeId, reloadKey]);

  const nothing = cards?.length === 0 && gaps?.length === 0;
  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-display text-base font-semibold text-ink">From real calls</h3>
        <p className="text-sm text-muted">
          {nothing
            ? "Nothing to fix yet. After each call, moments the agent didn't know or got wrong show up here, with what to teach it."
            : "Where the agent struggled on calls, with a fact or rule to teach it. Check each one, fill in what only you know, and add it."}
        </p>
      </div>
      {failed ? <p className="text-sm text-red-700 dark:text-red-300">Couldn&apos;t load everything from your calls. Reload to try again.</p> : null}
      {cards?.length ? (
        <ul className="space-y-2">
          {cards.map((card) => (
            <Suggestion
              key={card.id}
              card={card}
              employeeId={employeeId}
              onSaved={onSaved}
              onGone={(id) => setCards((list) => list?.filter((c) => c.id !== id) ?? null)}
              onRetest={onRetest}
            />
          ))}
        </ul>
      ) : null}
      {gaps?.length ? (
        <details className="rounded-lg border border-border bg-surface p-3" open={!cards?.length}>
          <summary className="cursor-pointer text-sm font-semibold text-ink">
            Questions it couldn&apos;t answer in the last 30 days ({gaps.length})
          </summary>
          <ul className="mt-2 divide-y divide-border">
            {gaps.map((gap) => (
              <li key={gap.question} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 text-ink">
                  {gap.question} <span className="text-xs text-muted">· asked {gap.count === 1 ? "once" : `${gap.count} times`}</span>
                </span>
                <SmallButton onClick={() => onTeach(`Callers ask: "${gap.question}"\nThe answer: `)}>Teach the answer</SmallButton>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
