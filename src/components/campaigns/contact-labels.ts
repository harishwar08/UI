import type { ContactWithCalls } from "@/lib/data/campaigns";
import type { CallAttempt, CampaignContact } from "@/lib/database.types";
import { leadResult } from "@/lib/leads/result";

/** How a campaign contact reads in the list and in its side sheet. */
export const CONTACT_STATUS: Record<CampaignContact["status"], { label: string; className: string }> = {
  queued: { label: "Waiting", className: "text-muted" },
  calling: { label: "On a call", className: "text-accent font-semibold" },
  completed: { label: "Picked up", className: "text-accent" },
  unreachable: { label: "No answer", className: "text-warn" },
  failed: { label: "Call failed", className: "text-warn" },
  do_not_call: { label: "Do not call", className: "text-muted line-through" },
};

export const OUTCOME: Record<string, string> = {
  interested: "Interested",
  not_interested: "Not interested",
  callback_requested: "Wants a callback",
  wrong_number: "Wrong number",
  no_answer: "No answer",
  unclear: "Unclear",
};

export type CallSlice = NonNullable<ContactWithCalls["leads"]>["call_attempts"][number];

export function byTime<T extends { created_at: string }>(calls: T[]): T[] {
  return [...calls].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** "2:40 PM" today, otherwise "9 Oct, 10:30 AM", in the campaign's zone. */
export function when(iso: string, timeZone: string): string {
  const date = new Date(iso);
  const day = (d: Date) => d.toLocaleDateString("en-IN", { timeZone });
  const time = date
    .toLocaleTimeString("en-IN", { timeZone, hour: "numeric", minute: "2-digit" })
    .replace(/[ap]m/, (suffix) => suffix.toUpperCase());
  return day(date) === day(new Date()) ? time : `${date.toLocaleDateString("en-IN", { timeZone, day: "numeric", month: "short" })}, ${time}`;
}

/**
 * The callback the customer asked for, with the gap from the call that asked for it,
 * since "call me in 5 minutes" is what they actually said.
 */
export function callbackLine(contact: ContactWithCalls, timeZone: string): { text: string; failed: boolean } | null {
  const lead = contact.leads;
  if (!lead?.callback_at || !lead.callback_status) return null;

  const calls = byTime(lead.call_attempts);
  const asked = [...calls].reverse().find((c) => c.outcome === "callback_requested" && c.created_at < lead.callback_at!) ?? calls[0];
  const minutes = asked ? Math.round((Date.parse(lead.callback_at) - Date.parse(asked.created_at)) / 60_000) : 0;
  // Only near callbacks read naturally as "in N minutes"; later ones are a time of day.
  const gap = minutes > 0 && minutes <= 180 ? ` · asked for ${minutes} min later` : "";
  const at = when(lead.callback_at, timeZone);

  switch (lead.callback_status) {
    case "scheduled":
      return { text: `Callback due ${at}${gap}`, failed: false };
    case "calling":
      return { text: `Calling back now${gap}`, failed: false };
    case "done":
      return { text: `Called back ${at}${gap}`, failed: false };
    case "failed":
      return { text: `Callback at ${at} didn't go out${gap}. Call by hand.`, failed: true };
  }
}

/**
 * A picked-up call with no outcome yet: the model was busy when it ended, and the minute tick
 * analyses it again for a day (reanalyseMissedCalls).
 */
export function pendingLabel(calledAt: string): string {
  return new Date().getTime() - Date.parse(calledAt) < 24 * 60 * 60 * 1000 ? "Analysing…" : "Not analysed";
}

/** Calls oldest first: "First call", then "Retry N", or "Callback" after a call that asked for one. */
export function callLabel(calls: Pick<CallAttempt, "outcome">[], index: number): string {
  if (index === 0) return "First call";
  return calls[index - 1]!.outcome === "callback_requested" ? "Callback" : `Retry ${index}`;
}

/** The latest outcome across a contact's calls, or what to show while the latest picked-up call is analysed. */
export function contactOutcome(slices: CallSlice[]): { outcome: string | null; pending: string | null } {
  const outcome = [...slices].reverse().find((a) => a.outcome)?.outcome ?? null;
  const unanalysed = outcome ? undefined : slices.find((a) => a.status === "connected");
  return { outcome, pending: unanalysed ? pendingLabel(unanalysed.created_at) : null };
}

/**
 * The filter chips above the campaign's contacts, in the order they show. Each contact lands in
 * exactly one result (the same reading the funnel cards count), plus "Appointments", which
 * overlaps with the rest.
 */
export const CONTACT_FILTERS = [
  { key: "all", label: "All" },
  { key: "interested", label: "Interested" },
  { key: "not_interested", label: "Not interested" },
  { key: "callback", label: "Wants a callback" },
  { key: "appointments", label: "Appointments" },
  { key: "unclear", label: "Unclear" },
  { key: "wrong_number", label: "Wrong number" },
  { key: "busy", label: "Call busy" },
  { key: "no_answer", label: "No answer" },
  { key: "failed", label: "Call failed" },
  { key: "calling", label: "On a call" },
  { key: "not_called", label: "Not called yet" },
  { key: "do_not_call", label: "Do not call" },
] as const;

export type ContactFilter = (typeof CONTACT_FILTERS)[number]["key"];

/** The one result chip a contact belongs to. */
export function contactResult(contact: ContactWithCalls): Exclude<ContactFilter, "all" | "appointments"> {
  if (contact.status === "do_not_call") return "do_not_call";
  const calls = byTime(contact.leads?.call_attempts ?? []);
  const result = leadResult(calls);
  if (result !== "not_reached") return result;
  // Never picked up: say why, from the latest try.
  const last = calls[calls.length - 1]!;
  if (last.status === "busy") return "busy";
  if (last.status === "failed") return "failed";
  return "no_answer";
}

export function matchesFilter(contact: ContactWithCalls, filter: ContactFilter): boolean {
  if (filter === "all") return true;
  if (filter === "appointments") return (contact.leads?.call_attempts ?? []).some((c) => c.visit_requested);
  return contactResult(contact) === filter;
}
