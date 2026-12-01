"use client";

import { ChevronDown, ChevronUp, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { ease } from "../motion";
import { IconButton } from "../ui/Button";
import { LineTabs } from "../ui/PillTabs";
import { clock, dateTime, OUTCOME_LABELS, STATUS_LABELS, type CallRow } from "./types";

type Tab = "transcript" | "details";

function Transcript({ call }: { call: CallRow }) {
  if (call.turns.length === 0) return <p className="py-10 text-center text-[0.8125rem] text-rf-muted">No transcript for this call.</p>;
  return (
    <ol className="space-y-3">
      {call.turns.map((t, i) => (
        <motion.li key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...ease.soft, delay: i * 0.03 }} className={`flex flex-col ${t.role === "agent" ? "items-start" : "items-end"}`}>
          <span className="mb-1 text-[0.7188rem] text-rf-muted">
            {t.role === "agent" ? call.agentName : call.leadName}
            {t.start !== null && <span className="ml-1.5 tabular-nums text-rf-subtle">{clock(t.start)}</span>}
          </span>
          <p className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[0.8125rem] leading-relaxed ${t.role === "agent" ? "bg-rf-tile text-rf-ink" : "bg-rf-brand-soft text-rf-ink"}`}>
            {t.text}
            {t.english && <span className="mt-1 block text-[0.75rem] text-rf-muted">{t.english}</span>}
          </p>
        </motion.li>
      ))}
    </ol>
  );
}

function Details({ call }: { call: CallRow }) {
  const rows: Array<[string, string]> = [
    ["Call Type", call.callType],
    ["Status", STATUS_LABELS[call.status]],
    ["Outcome", call.outcome ? OUTCOME_LABELS[call.outcome] ?? call.outcome : "—"],
    ["User identifier", call.phone],
    ["Attempt ID", call.attemptId],
    ["Interaction ID", call.interactionId ?? "—"],
    ["Agent", call.agentName],
    ["Campaign", call.campaign ?? "—"],
    ["Start Time", dateTime(call.createdAt)],
    ["Duration", clock(call.duration)],
    ...call.captured.map((c): [string, string] => [c.label, c.value]),
  ];
  return (
    <div className="space-y-5">
      {call.summary && (
        <section>
          <h3 className="mb-1.5 text-[0.7813rem] text-rf-muted">Summary</h3>
          <p className="text-[0.8125rem] leading-relaxed text-rf-ink">{call.summary}</p>
        </section>
      )}
      <dl className="divide-y divide-rf-line rounded-xl border border-rf-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 px-3.5 py-2.5 text-[0.8125rem]">
            <dt className="text-rf-muted">{k}</dt>
            <dd className="truncate text-right tabular-nums text-rf-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** A call's detail: slides in from the right over the logs, with its transcript and fields. */
export function CallDrawer({ call, onClose, onPrev, onNext }: { call: CallRow | null; onClose: () => void; onPrev?: () => void; onNext?: () => void }) {
  const [tab, setTab] = useState<Tab>("transcript");

  useEffect(() => {
    if (!call) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowUp" && onPrev) onPrev();
      if (e.key === "ArrowDown" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [call, onClose, onPrev, onNext]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {call && (
        <div className="rf-app fixed inset-0 z-[70]">
          <motion.div className="absolute inset-0 bg-[#1b1b18]/15" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.soft} onClick={onClose} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={`Call with ${call.leadName}`}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-y-2 right-2 flex w-[min(30rem,calc(100vw-1rem))] flex-col rounded-2xl bg-rf-card shadow-rf-dialog"
          >
            <header className="flex items-start justify-between gap-3 px-5 pt-4">
              <div className="min-w-0">
                <h2 className="truncate text-[0.9375rem] font-semibold">{call.leadName}</h2>
                <p className="mt-0.5 text-[0.7813rem] text-rf-muted">{call.phone} · {dateTime(call.createdAt)} · {clock(call.duration)}</p>
              </div>
              <div className="flex items-center gap-0.5">
                <IconButton label="Previous call" disabled={!onPrev} onClick={onPrev} className="disabled:opacity-40"><ChevronUp className="size-4" /></IconButton>
                <IconButton label="Next call" disabled={!onNext} onClick={onNext} className="disabled:opacity-40"><ChevronDown className="size-4" /></IconButton>
                <IconButton label="Close" onClick={onClose}><X className="size-4" /></IconButton>
              </div>
            </header>
            <div className="px-5 pt-3">
              <LineTabs value={tab} onChange={setTab} tabs={[{ value: "transcript", label: "Transcript" }, { value: "details", label: "Details" }]} />
            </div>
            <div className="rf-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={`${call.id}-${tab}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.fast}>
                  {tab === "transcript" ? <Transcript call={call} /> : <Details call={call} />}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
