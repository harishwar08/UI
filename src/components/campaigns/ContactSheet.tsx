"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { NeverCallButton } from "@/components/campaigns/CampaignControls";
import {
  byTime,
  callbackLine,
  callLabel,
  type CallSlice,
  CONTACT_STATUS,
  contactOutcome,
  OUTCOME,
  when,
} from "@/components/campaigns/contact-labels";
import { CallDetailsPanel } from "@/components/owner/CallDetailsPanel";
import { formatRupees } from "@/lib/billing/credits";
import type { ContactWithCalls } from "@/lib/data/campaigns";
import type { CallAttempt } from "@/lib/database.types";
import { formatPhone, formatSeconds } from "@/lib/format";
import { LEAD_RESULT, leadResult, type LeadResult } from "@/lib/leads/result";
import { formatCapturedValue, mergeCaptured } from "@/lib/voice/capture-fields";

type Props = {
  contact: ContactWithCalls;
  /** 1-based, in the list's order. */
  position: number;
  total: number;
  campaignId: string;
  canManage: boolean;
  timeZone: string;
  maxAttempts: number;
  callCache: Map<string, CallAttempt[]>;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
  onClose: () => void;
};

// Tones that read in both themes; the Leads page's badges are tuned for light only.
const RESULT_TONE: Record<LeadResult, { pill: string; avatar: string }> = {
  interested: { pill: "bg-accent-soft text-accent ring-1 ring-inset ring-accent/30", avatar: "bg-accent text-surface" },
  not_interested: { pill: "bg-danger/10 text-danger", avatar: "bg-danger/15 text-danger" },
  callback: {
    pill: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300",
    avatar: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300",
  },
  calling: { pill: "bg-accent-soft text-accent", avatar: "bg-accent-soft text-accent" },
  unclear: { pill: "bg-border/50 text-foreground", avatar: "bg-border/60 text-foreground" },
  wrong_number: { pill: "bg-border/50 text-muted", avatar: "bg-border/60 text-muted" },
  not_reached: { pill: "bg-border/50 text-muted", avatar: "bg-border/60 text-muted" },
  not_called: { pill: "border border-border text-muted", avatar: "bg-background text-muted ring-1 ring-inset ring-border" },
};

const MOOD: Record<NonNullable<CallAttempt["sentiment"]>, { label: string; dot: string }> = {
  positive: { label: "Positive", dot: "bg-accent" },
  neutral: { label: "Neutral", dot: "bg-muted" },
  negative: { label: "Negative", dot: "bg-danger" },
};

const CALL_DOT: Record<CallAttempt["status"], string> = {
  connected: "bg-accent text-surface",
  dispatched: "bg-accent-soft text-accent animate-pulse",
  no_answer: "bg-border/70 text-muted",
  busy: "bg-border/70 text-muted",
  failed: "bg-danger/15 text-danger",
};

const OUTCOME_PILL: Record<string, string> = {
  interested: "bg-accent-soft text-accent",
  not_interested: "bg-danger/10 text-danger",
  callback_requested: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300",
};

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return (words.length === 1 ? words[0]!.slice(0, 2) : `${words[0]![0]}${words[words.length - 1]![0]}`).toUpperCase();
}

/** In the campaign's zone, with the day: "23 Nov 2026, 4:00 PM". */
function fullTime(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleString("en-IN", { timeZone, dateStyle: "medium", timeStyle: "short" });
}

/**
 * One campaign contact in a sheet on the right: who they are, where they stand, what the agent
 * found out, and every call with its summary, transcript and recording. Mounted while a contact
 * is chosen; it slides in, pages through the list with ‹ › or the arrow keys, and slides out.
 */
export function ContactSheet(props: Props) {
  const { contact, position, total, onPrevious, onNext, onClose } = props;
  const ids = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // Where the last press began, so a drag out of the sheet onto the backdrop doesn't close it.
  const pressedBackdrop = useRef(false);
  const closing = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      element.showModal();
      closeButton.current?.focus({ preventScroll: true });
    }
  }, []);

  // Slides out, then closes; the timer covers a tab in the background, where animations don't run.
  function close() {
    const element = dialog.current;
    if (!element || closing.current) return;
    closing.current = true;
    element.dataset.closing = "";
    const done = () => {
      element.removeEventListener("animationend", onEnd);
      if (element.open) element.close();
    };
    // Children's animations bubble up too; only the sheet's own slide-out closes it.
    const onEnd = (e: AnimationEvent) => {
      if (e.target === element && e.animationName === "sheet-out") done();
    };
    element.addEventListener("animationend", onEnd);
    setTimeout(done, 320);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${ids}-name`}
      onClose={onClose}
      onCancel={(e) => {
        // Escape slides it out like the other ways of closing.
        e.preventDefault();
        close();
      }}
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedBackdrop.current) close();
      }}
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        // Left and right seek a recording or move a caret; only the sheet's own keys page.
        if ((e.target as HTMLElement).closest("input, textarea, select, audio, video, [contenteditable='true']")) return;
        const go = e.key === "ArrowLeft" || e.key === "k" ? onPrevious : e.key === "ArrowRight" || e.key === "j" ? onNext : undefined;
        if (go === undefined) return;
        e.preventDefault();
        go?.();
      }}
      // Pinned to the right edge at full height; Tailwind's reset zeroes the dialog's own margin.
      className="contact-sheet fixed inset-y-0 right-0 left-auto m-0 hidden h-dvh max-h-dvh w-full max-w-2xl flex-col overflow-hidden border-l border-border bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/40 backdrop:backdrop-blur-[2px] open:flex dark:backdrop:bg-black/60"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-1">
          <IconButton label="Previous contact" onClick={onPrevious ?? undefined} disabled={!onPrevious}>
            <path d="m15 6-6 6 6 6" />
          </IconButton>
          <span className="min-w-[4.5rem] text-center text-xs font-medium text-muted tabular-nums" aria-live="polite">
            {position} of {total}
          </span>
          <IconButton label="Next contact" onClick={onNext ?? undefined} disabled={!onNext}>
            <path d="m9 6 6 6-6 6" />
          </IconButton>
        </div>
        <IconButton label="Close" onClick={close} buttonRef={closeButton}>
          <path d="M6 6l12 12M18 6 6 18" />
        </IconButton>
      </div>

      {/* A fresh body per contact: its scroll starts at the top and it fades in. */}
      <ContactBody key={contact.id} {...props} nameId={`${ids}-name`} />
    </dialog>
  );
}

function ContactBody({
  contact,
  campaignId,
  canManage,
  timeZone,
  maxAttempts,
  callCache,
  nameId,
}: Props & { nameId: string }) {
  const slices = byTime(contact.leads?.call_attempts ?? []);
  const { calls, error, loading } = useContactCalls(campaignId, contact, slices, callCache);

  const result = leadResult(slices);
  const { pending } = contactOutcome(slices);
  const tone = RESULT_TONE[result];
  const status = CONTACT_STATUS[contact.status];
  const last = slices[slices.length - 1];

  const connected = (calls ?? []).filter((c) => c.status === "connected");
  const talkSeconds = connected.reduce((sum, c) => sum + (c.duration ?? 0), 0);
  const mood = [...connected].reverse().find((c) => c.sentiment)?.sentiment ?? null;

  return (
    <div className="sheet-swap flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <header className="px-5 pt-6 sm:px-8">
          <div className="flex items-start gap-4">
            <span
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-semibold ${tone.avatar}`}
              aria-hidden
            >
              {initials(contact.name)}
            </span>
            <div className="min-w-0 flex-1">
              <h2 id={nameId} className="truncate font-display text-2xl font-semibold text-ink">
                {contact.name}
              </h2>
              <div className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
                <a href={`tel:${contact.phone}`} className="tabular-nums hover:text-accent">
                  {formatPhone(contact.phone)}
                </a>
                <CopyButton text={contact.phone} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${pending ? RESULT_TONE.unclear.pill : tone.pill}`}>
                  {result === "calling" ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" aria-hidden /> : null}
                  {pending ?? LEAD_RESULT[result].label}
                </span>
                <span className="rounded-full border border-border px-2.5 py-1 font-medium">
                  <span className={status.className}>{status.label}</span>
                </span>
              </div>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Tries">
              <span className="flex items-center gap-2">
                <TryDots used={contact.attempts} max={maxAttempts} />
                <span>
                  {contact.attempts} of {Math.max(maxAttempts, contact.attempts)}
                </span>
              </span>
            </Stat>
            <Stat label="Talk time" loading={!calls && loading}>
              {talkSeconds ? formatSeconds(talkSeconds) : connected.length ? "Under 1s" : "None yet"}
            </Stat>
            <Stat label="Last call">{last ? when(last.created_at, timeZone) : "Not yet"}</Stat>
            <Stat label="Customer mood" loading={!calls && loading}>
              {mood ? (
                <span className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${MOOD[mood].dot}`} aria-hidden />
                  {MOOD[mood].label}
                </span>
              ) : (
                <span className="font-normal text-muted">—</span>
              )}
            </Stat>
          </dl>
        </header>

        <div className="space-y-8 px-5 pb-10 pt-6 sm:px-8">
          <NextSteps contact={contact} calls={calls} timeZone={timeZone} />

          {contact.notes ? (
            <Section title="Note from your list">
              <p className="rounded-xl bg-background px-4 py-3 text-sm leading-relaxed text-foreground">{contact.notes}</p>
            </Section>
          ) : null}

          {error && !calls ? <p className="rounded-xl border border-warn/40 bg-warn/5 px-4 py-3 text-sm text-warn">{error}</p> : null}

          {calls ? <FoundOut calls={calls} /> : loading ? <Skeleton /> : null}

          {calls ? <CallTimeline calls={calls} contact={contact} timeZone={timeZone} /> : null}
        </div>
      </div>

      <footer className="flex items-center gap-3 border-t border-border bg-surface px-5 py-3 sm:px-8">
        <p className="hidden text-xs text-muted sm:block">
          <Kbd>←</Kbd> <Kbd>→</Kbd> next contact · <Kbd>Esc</Kbd> close
        </p>
        <div className="ml-auto flex items-center gap-3">
          {loading && calls ? (
            <p className="text-xs text-muted" role="status">
              Refreshing…
            </p>
          ) : null}
          {canManage && contact.status !== "do_not_call" ? (
            <NeverCallButton
              phone={contact.phone}
              className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold text-muted transition hover:border-warn hover:text-warn disabled:opacity-50"
            />
          ) : null}
        </div>
      </footer>
    </div>
  );
}

/**
 * Every call to the contact, fetched when the sheet shows them and again whenever the list's
 * live refresh says something moved (a new try, an outcome, a callback), so a call that ended
 * since the page loaded shows up. The cache shows the last copy meanwhile.
 */
function useContactCalls(campaignId: string, contact: ContactWithCalls, slices: CallSlice[], cache: Map<string, CallAttempt[]>) {
  const url = `/api/campaigns/${campaignId}/contacts/${contact.id}/calls`;
  const signature = [
    contact.updated_at,
    contact.status,
    contact.leads?.callback_status ?? "",
    ...slices.map((s) => `${s.created_at}:${s.status}:${s.outcome ?? ""}`),
  ].join("|");
  const [state, setState] = useState<{ key: string; calls: CallAttempt[] | null; error: string }>(() => ({
    key: "",
    calls: cache.get(contact.id) ?? null,
    error: "",
  }));

  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Could not load the calls.");
        const calls = data.calls as CallAttempt[];
        cache.set(contact.id, calls);
        setState({ key: signature, calls, error: "" });
      })
      .catch((err: Error) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({ key: signature, calls: prev.calls, error: err.message }));
      });
    return () => controller.abort();
  }, [url, signature, cache, contact.id]);

  return { calls: state.calls, error: state.error, loading: state.key !== signature };
}

/** What happens next, or what needs the owner: a callback, an appointment, the next try, an error. */
function NextSteps({ contact, calls, timeZone }: { contact: ContactWithCalls; calls: CallAttempt[] | null; timeZone: string }) {
  const items: ReactNode[] = [];
  const callback = callbackLine(contact, timeZone);

  if (contact.status === "calling") {
    items.push(
      <Callout key="calling" tone="accent" icon={<PhoneGlyph />} title="On a call right now">
        The summary, transcript and recording appear here when it ends.
      </Callout>,
    );
  }
  if (callback) {
    items.push(
      <Callout key="callback" tone={callback.failed ? "warn" : "amber"} icon={<ClockGlyph />} title={callback.failed ? "Callback missed" : "Callback"}>
        {callback.text}
      </Callout>,
    );
  }

  // The newest call that agreed a visit, and the newest time agreed for it, as the Leads page reads them.
  const visits = [...(calls ?? [])].filter((c) => c.visit_requested).reverse();
  if (visits.length) {
    const at = visits.find((c) => c.preferred_visit_at)?.preferred_visit_at;
    items.push(
      <Callout key="visit" tone="accent" icon={<CalendarGlyph />} title="Appointment requested">
        {at ? fullTime(at, timeZone) : "No time agreed on the call yet. Confirm it with them."}
      </Callout>,
    );
  }

  if (contact.status === "queued") {
    items.push(
      <Callout key="queued" tone="neutral" icon={<ClockGlyph />} title={contact.attempts > 0 ? "Next try" : "Waiting to be called"}>
        {contact.attempts > 0 ? `Calling again ${when(contact.next_attempt_at, timeZone)}.` : "This contact hasn't been called yet."}
      </Callout>,
    );
  }
  if (contact.status === "do_not_call") {
    items.push(
      <Callout key="dnc" tone="neutral" icon={<BlockGlyph />} title="On the do-not-call list">
        This number is skipped in this campaign and every future one.
      </Callout>,
    );
  }
  if (contact.last_error) {
    items.push(
      <Callout key="error" tone="warn" icon={<AlertGlyph />} title="Last call didn't go through">
        {contact.last_error}
      </Callout>,
    );
  }

  return items.length ? <div className="space-y-2.5">{items}</div> : null;
}

/** Every call's answers, newest first so a later call corrects an earlier one, with topics and questions left open. */
function FoundOut({ calls }: { calls: CallAttempt[] }) {
  const talked = calls.some((c) => c.status === "connected");
  const captured = mergeCaptured(calls)
    .map((item) => ({ label: item.label, value: formatCapturedValue(item), required: item.required === true }))
    .filter((item) => item.value !== null || (item.required && talked));
  const newest = [...calls].reverse();
  const topics = [...new Set(newest.flatMap((c) => c.topics ?? []))];
  const questions = [...new Set(newest.flatMap((c) => c.unanswered_questions ?? []))];
  const whatsapp = calls.some((c) => c.whatsapp_requested);

  if (!captured.length && !topics.length && !questions.length && !whatsapp) return null;

  return (
    <Section title="What we found out">
      {captured.length ? (
        <dl className="grid gap-2 sm:grid-cols-2">
          {captured.map((item) => (
            <div key={item.label} className="rounded-xl border border-border px-3.5 py-2.5">
              <dt className="text-xs text-muted">{item.label}</dt>
              <dd className={`mt-0.5 text-sm font-medium ${item.value === null ? "text-amber-700 dark:text-amber-300" : "text-ink"}`}>
                {item.value ?? "Not found out"}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {topics.length || whatsapp ? (
        <div className={captured.length ? "mt-4" : ""}>
          <p className="text-xs font-medium text-muted">Talked about</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {whatsapp ? (
              <li className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">Asked for details on WhatsApp</li>
            ) : null}
            {topics.map((topic) => (
              <li key={topic} className="rounded-full bg-background px-2.5 py-1 text-xs font-medium text-foreground ring-1 ring-inset ring-border">
                {topic}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {questions.length ? (
        <div className="mt-4 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 dark:border-amber-700/40 dark:bg-amber-900/15">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-300">Questions the agent couldn&apos;t answer</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-amber-900/90 dark:text-amber-200/90">
            {questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </Section>
  );
}

/** The calls newest first, on a line; the latest opens with its transcript showing. */
function CallTimeline({ calls, contact, timeZone }: { calls: CallAttempt[]; contact: ContactWithCalls; timeZone: string }) {
  if (!calls.length) {
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-10 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-background text-muted">
          <PhoneGlyph />
        </span>
        <p className="mt-3 text-sm font-semibold text-ink">{contact.status === "do_not_call" ? "Never called" : "No calls yet"}</p>
        <p className="mt-1 max-w-xs text-sm text-muted">
          {contact.status === "do_not_call"
            ? "This number is on the do-not-call list."
            : "Calls, summaries and recordings show up here as soon as the agent rings them."}
        </p>
      </div>
    );
  }

  const labelled = calls.map((call, i) => ({ call, label: callLabel(calls, i) })).reverse();

  return (
    <Section title={`Calls (${calls.length})`}>
      <ol className="relative">
        {labelled.map(({ call, label }, i) => (
          <li key={call.id} className="relative pb-8 pl-10 last:pb-0">
            {i < labelled.length - 1 ? <span className="absolute bottom-0 left-[13px] top-8 w-px bg-border" aria-hidden /> : null}
            <span className={`absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full ${CALL_DOT[call.status]}`} aria-hidden>
              <PhoneGlyph small missed={call.status !== "connected" && call.status !== "dispatched"} />
            </span>

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5">
              <h4 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                {label}
                {i === 0 && calls.length > 1 ? <span className="text-xs font-medium text-muted">· Latest</span> : null}
                {call.outcome ? (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${OUTCOME_PILL[call.outcome] ?? "bg-border/50 text-foreground"}`}>
                    {OUTCOME[call.outcome] ?? call.outcome}
                  </span>
                ) : null}
              </h4>
              <span className="text-xs text-muted tabular-nums">
                {[when(call.created_at, timeZone), call.duration ? formatSeconds(call.duration) : null, call.charge_paise ? formatRupees(call.charge_paise) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>

            {call.summary ? (
              <div className="mt-3 rounded-xl bg-background p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Summary</p>
                <p className="mt-1.5 text-sm leading-relaxed text-foreground">{call.summary}</p>
              </div>
            ) : null}

            {call.status === "dispatched" ? (
              <p className="mt-3 text-sm text-muted">This call is still going on. Its summary, transcript and recording appear when it ends.</p>
            ) : (
              <CallDetailsPanel attempt={call} transcriptOpen={i === 0} />
            )}
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Stat({ label, loading = false, children }: { label: string; loading?: boolean; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-background/60 px-3.5 py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{label}</dt>
      <dd className="mt-1.5 text-sm font-semibold text-ink tabular-nums">
        {loading ? <span className="block h-4 w-14 animate-pulse rounded bg-border/70" aria-label="Loading" /> : children}
      </dd>
    </div>
  );
}

/** Used tries filled, the rest hollow; more than six reads as a number alone. */
function TryDots({ used, max }: { used: number; max: number }) {
  const slots = Math.max(used, max);
  if (slots > 6) return null;
  return (
    <span className="flex gap-1" aria-hidden>
      {Array.from({ length: slots }, (_, i) => (
        <span key={i} className={`h-2 w-2 rounded-full ${i < used ? "bg-accent" : "ring-1 ring-inset ring-border"}`} />
      ))}
    </span>
  );
}

const CALLOUT_TONE = {
  accent: "border-accent/30 bg-accent-soft/60 text-accent",
  amber: "border-amber-300/60 bg-amber-50 text-amber-900 dark:border-amber-700/40 dark:bg-amber-900/15 dark:text-amber-300",
  warn: "border-warn/40 bg-warn/5 text-warn",
  neutral: "border-border bg-background text-muted",
} as const;

function Callout({ tone, icon, title, children }: { tone: keyof typeof CALLOUT_TONE; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className={`flex gap-3 rounded-xl border px-4 py-3 ${CALLOUT_TONE[tone]}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-foreground/90">{children}</p>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-3" aria-label="Loading calls" role="status">
      <div className="h-3 w-32 animate-pulse rounded bg-border/70" />
      <div className="h-20 animate-pulse rounded-xl bg-border/40" />
      <div className="h-28 animate-pulse rounded-xl bg-border/40" />
    </div>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded border border-border bg-background px-1 font-sans text-[11px] text-foreground">
      {children}
    </kbd>
  );
}

function IconButton({
  label,
  onClick,
  disabled = false,
  buttonRef,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  buttonRef?: React.Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="rounded-lg p-1.5 text-muted transition hover:bg-background hover:text-ink disabled:pointer-events-none disabled:opacity-30"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard blocked: the number is on screen to copy by hand.
        }
      }}
      aria-label={copied ? "Copied" : "Copy number"}
      title={copied ? "Copied" : "Copy number"}
      className={`rounded-md p-1 transition hover:bg-background ${copied ? "text-accent" : "text-muted hover:text-ink"}`}
    >
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {copied ? (
          <path d="M5 12.5 10 17 19 7" />
        ) : (
          <>
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15V5a2 2 0 0 1 2-2h8" />
          </>
        )}
      </svg>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

function Glyph({ children, small = false }: { children: ReactNode; small?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={small ? "h-3.5 w-3.5" : "h-4 w-4"} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

function PhoneGlyph({ small = false, missed = false }: { small?: boolean; missed?: boolean }) {
  return (
    <Glyph small={small}>
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
      {missed ? <path d="m16 2 6 6M22 2l-6 6" /> : null}
    </Glyph>
  );
}

function ClockGlyph() {
  return (
    <Glyph>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Glyph>
  );
}

function CalendarGlyph() {
  return (
    <Glyph>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </Glyph>
  );
}

function AlertGlyph() {
  return (
    <Glyph>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </Glyph>
  );
}

function BlockGlyph() {
  return (
    <Glyph>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.7 5.7 12.6 12.6" />
    </Glyph>
  );
}
