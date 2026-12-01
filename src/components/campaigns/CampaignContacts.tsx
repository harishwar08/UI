"use client";

import { useEffect, useMemo, useState } from "react";

import { NeverCallButton } from "@/components/campaigns/CampaignControls";
import { ContactSheet } from "@/components/campaigns/ContactSheet";
import {
  byTime,
  callbackLine,
  CONTACT_FILTERS,
  CONTACT_STATUS,
  type ContactFilter,
  contactOutcome,
  matchesFilter,
  OUTCOME,
} from "@/components/campaigns/contact-labels";
import type { ContactWithCalls } from "@/lib/data/campaigns";
import type { CallAttempt } from "@/lib/database.types";

/**
 * The campaign's contacts. A row opens that contact's side sheet with every call, its summary,
 * transcript and recording, and what the agent found out; the sheet pages through the list.
 * Chips above it narrow the list to one result (Interested, Call busy, ...), with counts.
 */
export function CampaignContacts({
  contacts: allContacts,
  campaignId,
  canManage,
  timeZone,
  maxAttempts,
}: {
  contacts: ContactWithCalls[];
  campaignId: string;
  canManage: boolean;
  timeZone: string;
  maxAttempts: number;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<ContactFilter>("all");
  const counts = useMemo(
    () => new Map(CONTACT_FILTERS.map((f) => [f.key, allContacts.filter((c) => matchesFilter(c, f.key)).length])),
    [allContacts],
  );
  const contacts = useMemo(() => allContacts.filter((c) => matchesFilter(c, filter)), [allContacts, filter]);
  // Calls already loaded, by contact, so paging back and forth shows them at once while they refresh.
  const [callCache] = useState(() => new Map<string, CallAttempt[]>());
  const index = selectedId ? contacts.findIndex((c) => c.id === selectedId) : -1;
  const selected = index >= 0 ? contacts[index]! : null;

  // The list behind the sheet follows along as the owner pages through it.
  useEffect(() => {
    if (!selectedId) return;
    document.querySelector(`[data-contact-row="${selectedId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  return (
    <>
      <div role="group" aria-label="Show contacts" className="mt-4 flex flex-wrap gap-2">
        {CONTACT_FILTERS.filter((f) => f.key === "all" || f.key === filter || counts.get(f.key)).map((f) => {
          const on = f.key === filter;
          return (
            <button
              key={f.key}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setFilter(f.key);
                setSelectedId(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                on
                  ? "border-accent bg-accent text-white"
                  : "border-border bg-surface text-foreground hover:border-accent/60 hover:text-ink"
              }`}
            >
              {f.label}
              <span className={`tabular-nums text-xs ${on ? "text-white/80" : "text-muted"}`}>{counts.get(f.key) ?? 0}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="bg-background text-left text-xs uppercase tracking-[0.1em] text-muted">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Name</th>
              <th className="px-4 py-2.5 font-semibold">Phone</th>
              <th className="px-4 py-2.5 font-semibold">Status</th>
              <th className="px-4 py-2.5 text-right font-semibold">Tries</th>
              <th className="px-4 py-2.5 font-semibold">Outcome</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {contacts.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  No contacts here yet.
                </td>
              </tr>
            ) : null}
            {contacts.map((contact) => (
              <ContactRow
                key={contact.id}
                contact={contact}
                canManage={canManage}
                timeZone={timeZone}
                selected={contact.id === selectedId}
                onOpen={() => setSelectedId(contact.id)}
              />
            ))}
          </tbody>
        </table>
      </div>

      {selected ? (
        <ContactSheet
          contact={selected}
          position={index + 1}
          total={contacts.length}
          campaignId={campaignId}
          canManage={canManage}
          timeZone={timeZone}
          maxAttempts={maxAttempts}
          callCache={callCache}
          onPrevious={index > 0 ? () => setSelectedId(contacts[index - 1]!.id) : null}
          onNext={index < contacts.length - 1 ? () => setSelectedId(contacts[index + 1]!.id) : null}
          onClose={() => setSelectedId(null)}
        />
      ) : null}
    </>
  );
}

function ContactRow({
  contact,
  canManage,
  timeZone,
  selected,
  onOpen,
}: {
  contact: ContactWithCalls;
  canManage: boolean;
  timeZone: string;
  selected: boolean;
  onOpen: () => void;
}) {
  const status = CONTACT_STATUS[contact.status];
  const { outcome, pending } = contactOutcome(byTime(contact.leads?.call_attempts ?? []));
  const callback = callbackLine(contact, timeZone);
  const retryAt =
    contact.status === "queued" && contact.attempts > 0
      ? new Date(contact.next_attempt_at).toLocaleTimeString("en-IN", { timeStyle: "short", timeZone })
      : null;

  return (
    <tr
      data-contact-row={contact.id}
      onClick={onOpen}
      className={`group cursor-pointer transition-colors ${
        selected ? "bg-accent-soft/60 shadow-[inset_3px_0_0_var(--accent)]" : "hover:bg-background/70"
      }`}
    >
      <td className="px-4 py-2.5 text-ink">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          className="flex items-start gap-2 text-left"
        >
          <svg
            viewBox="0 0 24 24"
            className={`mt-0.5 h-4 w-4 shrink-0 transition ${
              selected ? "text-accent" : "text-muted group-hover:translate-x-0.5 group-hover:text-accent"
            }`}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
          <span>
            <span className="font-medium">{contact.name}</span>
            {contact.notes ? <span className="block text-xs text-muted">{contact.notes}</span> : null}
          </span>
        </button>
      </td>
      <td className="px-4 py-2.5 tabular-nums text-foreground">{contact.phone}</td>
      <td className="px-4 py-2.5">
        <span className={status.className}>{status.label}</span>
        {retryAt ? <span className="block text-xs text-muted">Retry at {retryAt}</span> : null}
        {contact.last_error ? <span className="block text-xs text-warn">{contact.last_error}</span> : null}
      </td>
      <td className="px-4 py-2.5 text-right tabular-nums">{contact.attempts}</td>
      <td className="px-4 py-2.5 text-foreground">
        {outcome ? OUTCOME[outcome] ?? outcome : <span className="text-muted">{pending ?? "—"}</span>}
        {callback ? <span className={`block text-xs font-medium ${callback.failed ? "text-warn" : "text-accent"}`}>{callback.text}</span> : null}
      </td>
      <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
        {canManage && contact.status !== "do_not_call" ? <NeverCallButton phone={contact.phone} /> : null}
      </td>
    </tr>
  );
}
