"use client";

import { useEffect, type ReactNode } from "react";

import { input } from "@/components/studio/fields";
import type { SampleLead } from "@/lib/studio/compile";

/**
 * A panel on the right of the editor for trying the agent; it stays open while you switch sections.
 * Docked beside the section on wide screens (2xl), over the editor's right side on narrower ones.
 */
export function TestPanel({ title, hint, onClose, children }: { title: string; hint: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <aside
      aria-label={title}
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl 2xl:static 2xl:z-auto 2xl:w-96 2xl:max-w-none 2xl:shrink-0 2xl:shadow-none"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <p className="text-xs text-muted">{hint}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={`Close ${title.toLowerCase()}`} className="rounded-full px-2 py-1 text-lg leading-none text-muted hover:bg-background hover:text-ink">
          ×
        </button>
      </div>
      {children}
    </aside>
  );
}

/** Who the owner plays: the agent fills {{lead_name}} and {{lead_enquiry}} with these. */
export function SampleLeadFields({ lead, onChange }: { lead: SampleLead; onChange: (lead: SampleLead) => void }) {
  return (
    <details className="border-b border-border px-4 py-2 text-sm">
      <summary className="cursor-pointer text-muted">
        You&apos;re playing <span className="font-semibold text-ink">{lead.name || "the lead"}</span>
        {lead.enquiry ? <>, who asked about {lead.enquiry}</> : null}
      </summary>
      <div className="mt-2 grid gap-2 pb-1 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-xs text-muted">Your name on the call</span>
          <input value={lead.name} maxLength={60} onChange={(e) => onChange({ ...lead, name: e.target.value })} className={input} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted">What you asked about</span>
          <input
            value={lead.enquiry}
            maxLength={200}
            placeholder="Empty: a general enquiry"
            onChange={(e) => onChange({ ...lead, enquiry: e.target.value })}
            className={input}
          />
        </label>
      </div>
    </details>
  );
}

export type Line = { role: "agent" | "caller"; text: string; sources?: string[] };

/**
 * A conversation in the bubbles Priya's chat on the landing page uses: the agent on the left in a tint,
 * the caller on the right in the brand blue, each with its tail corner. Who spoke is read out, not shown.
 */
export function Conversation({ lines, agentName, note }: { lines: Line[]; agentName: string; note?: string | null }) {
  return (
    <ol className="flex flex-col gap-2.5">
      {lines.map((line, i) => (
        <li
          key={i}
          // Relative keeps the screen-reader name inside the bubble, so it scrolls with the chat, not the page.
          className={`relative max-w-[85%] rounded-[18px] px-3.5 py-2.5 text-[14.5px] leading-normal ${
            line.role === "agent" ? "self-start rounded-bl-md bg-background text-foreground" : "self-end rounded-br-md bg-accent text-surface"
          }`}
        >
          <span className="sr-only">{line.role === "agent" ? agentName : "You"}: </span>
          <p className="whitespace-pre-wrap">{line.text}</p>
          {line.sources?.length ? <p className="mt-1 text-[11px] text-muted">Used: {line.sources.join(", ")}</p> : null}
        </li>
      ))}
      {note ? <li className="self-center text-center text-xs text-muted">{note}</li> : null}
    </ol>
  );
}
