import type { CallAttempt, Lead } from "@/lib/database.types";
import { secondsToFirstCall, type LeadWithCalls } from "@/lib/data/leads";
import { formatRupees } from "@/lib/billing/credits";
import { formatTalkTime } from "@/lib/billing/plans";
import { CallDetailsPanel } from "@/components/owner/CallDetailsPanel";
import { formatSeconds } from "@/lib/format";
import { campaignOf, sourceLabel } from "@/lib/leads/attribution";
import { nextCallingTime } from "@/lib/leads/calling-hours";
import { LEAD_RESULT, leadResult, type LeadResult } from "@/lib/leads/result";
import { formatCapturedValue, mergeCaptured } from "@/lib/voice/capture-fields";
import { forOwner } from "@/lib/voice/owner-error";

const STATUS_STYLES: Record<Lead["status"], string> = {
  new: "bg-border/40 text-foreground",
  calling: "bg-accent-soft text-accent",
  contacted: "bg-accent-soft text-accent",
  unreachable: "bg-border/40 text-muted",
  converted: "bg-accent text-surface",
  closed: "bg-border/40 text-muted",
};

const CALLBACK_BADGE: Record<NonNullable<Lead["callback_status"]>, { text: string; style: string }> = {
  scheduled: { text: "Callback", style: "bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-300" },
  calling: { text: "Calling back now", style: "bg-accent-soft text-accent" },
  done: { text: "Called back", style: "bg-border/40 text-muted" },
  failed: { text: "Callback failed: call by hand", style: "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300" },
};

// A coloured edge for the results an owner acts on, so a long list can be scanned by eye.
const RESULT_EDGE: Partial<Record<LeadResult, string>> = {
  interested: "border-l-4 border-l-accent",
  not_interested: "border-l-4 border-l-danger",
  callback: "border-l-4 border-l-amber-400",
};

function callbackTime(value: Date, withDay = true): string {
  return value.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    ...(withDay ? { day: "numeric", month: "short" } : {}),
    hour: "numeric",
    minute: "2-digit",
  });
}

// When the callback will ring: one asked for out of calling hours waits for the next 9 am.
function callbackRings(value: string): string {
  const asked = new Date(value);
  const rings = nextCallingTime(asked, "Asia/Kolkata");
  return rings === asked ? callbackTime(asked) : `${callbackTime(rings)} (asked for ${callbackTime(asked, false)})`;
}

// In India's time, as callbackTime is: the card renders on the server, whose clock is UTC.
function formatDateTime(value: string | null): string | null {
  if (!value) return null;
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * The newest call that agreed a visit, so a later unanswered retry doesn't hide it, and the newest
 * time agreed for it: a later call that confirms the visit without a time keeps it, as the calendar does.
 */
function visitOf(lead: LeadWithCalls): { visit: CallAttempt | null; at: string | null } {
  const visits = (lead.call_attempts ?? []).filter((a) => a.visit_requested).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return { visit: visits[0] ?? null, at: visits.find((a) => a.preferred_visit_at)?.preferred_visit_at ?? null };
}

type LeadCallCardProps = {
  lead: LeadWithCalls;
  attempt: CallAttempt | null;
};

export function LeadCallCard({ lead, attempt }: LeadCallCardProps) {
  const { visit, at } = visitOf(lead);
  const visitAt = formatDateTime(at);
  const campaign = campaignOf(lead.utm);
  const waited = secondsToFirstCall(lead);
  const result = leadResult(lead.call_attempts);
  // Every call's answers, so a retry that didn't get as far keeps what an earlier one found out. A
  // field to make sure of shows as not found out once someone has actually talked to the agent.
  const talked = (lead.call_attempts ?? []).some((a) => a.status === "connected");
  const captured = mergeCaptured(lead.call_attempts ?? [])
    .map((item) => ({ label: item.label, value: formatCapturedValue(item), required: item.required === true }))
    .filter((item) => item.value !== null || (item.required && talked));

  return (
    <article className={`rounded-xl border border-border bg-surface p-5 ${RESULT_EDGE[result] ?? ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink">{lead.name}</h3>
          <p className="mt-0.5 text-xs text-muted">
            {lead.phone}
            {lead.email ? ` · ${lead.email}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${LEAD_RESULT[result].badge}`}>
            {LEAD_RESULT[result].label}
          </span>
          {lead.callback_status === "scheduled" && lead.waiting_for_line ? (
            // A first call held back while all the business's own lines are on calls (numbers/lines.ts).
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${CALLBACK_BADGE.scheduled.style}`}>Waiting for a free line</span>
          ) : lead.callback_status ? (
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${CALLBACK_BADGE[lead.callback_status].style}`}>
              {CALLBACK_BADGE[lead.callback_status].text}
              {lead.callback_status === "scheduled" && lead.callback_at ? `: ${callbackRings(lead.callback_at)}` : ""}
            </span>
          ) : null}
          {visit ? (
            <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-surface">
              Appointment requested
            </span>
          ) : null}
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${STATUS_STYLES[lead.status]}`}
          >
            {lead.status}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-border px-2.5 py-1 text-foreground">
          <span className="text-muted">Source: </span>
          {sourceLabel(lead.source)}
        </span>
        {campaign ? (
          <span className="rounded-full border border-border px-2.5 py-1 text-foreground">
            <span className="text-muted">Campaign: </span>
            {campaign}
          </span>
        ) : null}
        {waited !== null ? (
          <span className="rounded-full border border-border px-2.5 py-1 text-foreground">
            <span className="text-muted">Called in: </span>
            {formatSeconds(waited)}
          </span>
        ) : null}
      </div>

      {lead.enquiry ? (
        <p className="mt-3 text-sm text-foreground">
          <span className="text-muted">Enquiry: </span>
          {lead.enquiry}
        </p>
      ) : null}

      {attempt?.summary ? (
        <div className="mt-4 rounded-lg bg-background p-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
            Call summary
          </p>
          <p className="mt-2 text-sm leading-relaxed text-foreground">{attempt.summary}</p>
        </div>
      ) : null}

      {captured.length > 0 ? (
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {captured.map((item) => (
            <div key={item.label} className="flex gap-2">
              <dt className="shrink-0 text-muted">{item.label}:</dt>
              <dd className={item.value === null ? "text-amber-900 dark:text-amber-300" : "text-foreground"}>{item.value ?? "Not found out"}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {visitAt ? (
        <p className="mt-3 text-sm text-accent">Preferred time: {visitAt}</p>
      ) : visit ? (
        <p className="mt-3 text-sm text-accent">Preferred time: not agreed on the call yet. Confirm it with them.</p>
      ) : null}

      {attempt && attempt.status !== "dispatched" ? <CallDetailsPanel attempt={attempt} /> : null}

      <p className="mt-4 text-xs text-muted">
        {formatDateTime(lead.created_at)}
        {attempt?.duration ? ` · call lasted ${attempt.duration}s` : ""}
        {attempt?.charge_paise ? ` · billed ${formatTalkTime(attempt.billed_seconds ?? (attempt.billed_minutes ?? 0) * 60)}, ${formatRupees(attempt.charge_paise)}` : ""}
        {attempt?.failure_reason ? ` · ${forOwner(attempt.failure_reason)}` : ""}
      </p>
    </article>
  );
}
