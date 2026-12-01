"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { NO_TURNSTILE_TOKEN, useTurnstile } from "@/components/ui/useTurnstile";
import type { DemoAgentCard, DemoAgentId } from "@/landing/demo-call/agents";

/**
 * "Get a call from our agent": a dialog where the visitor picks one of the demo agents, enters
 * their number, and our agent rings them for one free minute. The dialog follows the call's progress.
 */

const OPEN_EVENT = "demo-call:open";

type CallStatus = "queued" | "dialling" | "on_call" | "ended" | "no_answer" | "busy" | "failed";

const FINISHED: CallStatus[] = ["ended", "no_answer", "busy", "failed"];
const POLL_MS = 1500;
/** Stop asking after this long, whatever the call is doing. */
const POLL_FOR_MS = 4 * 60_000;

/** Each demo business as a line icon: a home, a phone, a shopping basket, an appointment calendar. */
const AGENT_ICONS: Record<DemoAgentId, string[]> = {
  "real-estate": ["M3.5 10.5 12 3.5l8.5 7", "M5.5 9v11h13V9", "M10 20v-5.5h4V20"],
  "mobile-store": [
    "M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5Z",
    "M11 18h2",
  ],
  kirana: [
    "M4 9h16l-1.5 10.5a1.5 1.5 0 0 1-1.5 1.3H7a1.5 1.5 0 0 1-1.5-1.3Z",
    "M8.5 9 11 4",
    "M15.5 9 13 4",
    "M9.5 13v4",
    "M14.5 13v4",
  ],
  clinic: [
    "M5 5h14a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 5 5Z",
    "M3.5 10h17",
    "M8 3v4",
    "M16 3v4",
    "M12 12.5v5",
    "M9.5 15h5",
  ],
};
const PHONE_ICON = [
  "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z",
];
const CHECK_ICON = ["M5 12.5l4.5 4.5L19 7.5"];

type OpenRequest = { opener?: HTMLElement; agent?: DemoAgentId };

/** Opens the demo call dialog from anywhere on the page, with `agent` picked if given. */
export function DemoCallButton({ className, children, agent }: { className?: string; children: ReactNode; agent?: DemoAgentId }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={className}
      onClick={(e) => window.dispatchEvent(new CustomEvent<OpenRequest>(OPEN_EVENT, { detail: { opener: e.currentTarget, agent } }))}
    >
      {children}
    </button>
  );
}

function prettyNumber(digits: string): string {
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
}

/** Seconds as m:ss. */
function clock(total: number): string {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function LineIcon({ paths, className = "h-5 w-5", strokeWidth = 1.8 }: { paths: string[]; className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

function StepLabel({ step, children }: { step: number; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-sm font-semibold text-(--lp-label)">
      <span
        className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-(--lp-selected) text-[11px] font-semibold text-white"
        aria-hidden
      >
        {step}
      </span>
      {children}
    </span>
  );
}

export function DemoCallDialog({
  agents,
  callerId,
  seconds,
  contact,
}: {
  agents: DemoAgentCard[];
  callerId: string;
  seconds: number;
  contact: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  /** Where focus goes back to when the dialog closes. */
  const openerRef = useRef<HTMLElement | null>(null);
  /** Takes focus once a call starts, since the button that started it goes away. */
  const statusRef = useRef<HTMLDivElement>(null);
  // A press that starts inside the dialog and ends on the backdrop isn't a backdrop click.
  const pressedBackdrop = useRef(false);
  const titleId = useId();

  const [agentId, setAgentId] = useState(agents[0]?.id);
  const [number, setNumber] = useState("");
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [call, setCall] = useState<{ id: string; status: CallStatus; seconds: number | null; startedAt: number } | null>(null);
  const [onCallSince, setOnCallSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const turnstile = useTurnstile("demo_call");

  const digits = number.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  const validNumber = /^[6-9]\d{9}$/.test(digits);
  const active = call !== null && !FINISHED.includes(call.status);
  const agent = agents.find((a) => a.id === agentId) ?? agents[0]!;
  // Why the button is still greyed out, once the visitor has started on the number.
  const missing =
    digits && !validNumber ? "Enter your 10-digit mobile number." : validNumber && !consent ? "Tick the box to agree to the call." : null;

  // The open listener below is set up once, so it reads whether a call is on from here.
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const callId = call?.id;
  const startedAt = call?.startedAt ?? 0;
  const finished = !call || FINISHED.includes(call.status);

  // Opens on a DemoCallButton, or on arriving from a #try link made before the form moved in here.
  useEffect(() => {
    function open(opener: HTMLElement | null, pick?: DemoAgentId) {
      const dialog = dialogRef.current;
      if (!dialog || dialog.open) return;
      // A call already on keeps its agent.
      if (pick && !activeRef.current) setAgentId(pick);
      openerRef.current = opener;
      dialog.showModal();
      document.documentElement.style.overflow = "hidden";
    }
    const listener = (event: Event) => {
      const request = (event as CustomEvent<OpenRequest>).detail;
      open(request?.opener ?? null, request?.agent);
    };
    const fromLink = () => {
      if (window.location.hash === "#try") open(null);
    };
    window.addEventListener(OPEN_EVENT, listener);
    window.addEventListener("hashchange", fromLink);
    const initial = setTimeout(fromLink);
    return () => {
      window.removeEventListener(OPEN_EVENT, listener);
      window.removeEventListener("hashchange", fromLink);
      clearTimeout(initial);
    };
  }, []);

  // Follows the call until it's over.
  useEffect(() => {
    if (!callId || finished) return;
    const id = callId;
    const timer = setInterval(async () => {
      if (Date.now() - startedAt > POLL_FOR_MS) return clearInterval(timer);
      const res = await fetch(`/api/demo-call/${id}`, { cache: "no-store" }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { status?: CallStatus; seconds?: number | null } | null;
      if (!body?.status) return;
      if (body.status === "on_call") setOnCallSince((since) => since ?? Date.now());
      setCall((current) => (current && current.id === id ? { ...current, status: body.status!, seconds: body.seconds ?? null } : current));
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [callId, finished, startedAt]);

  // The on-call clock.
  useEffect(() => {
    if (call?.status !== "on_call") return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [call?.status]);

  function close() {
    dialogRef.current?.close();
  }

  async function requestCall(event: React.FormEvent) {
    event.preventDefault();
    if (!validNumber || !consent || sending || active) return;
    setSending(true);
    setError(null);
    setOnCallSince(null);
    try {
      const turnstileToken = await turnstile.getToken();
      if (turnstileToken === null) throw new Error(NO_TURNSTILE_TOKEN);
      const res = await fetch("/api/demo-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent: agent.id, phone: `+91${digits}`, consent, turnstileToken }),
      });
      turnstile.reset();
      const body = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok || !body?.id) throw new Error(body?.error ?? "We couldn't start the call. Please try again.");
      setCall({ id: body.id, status: "queued", seconds: null, startedAt: Date.now() });
      requestAnimationFrame(() => statusRef.current?.focus());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  const elapsed = onCallSince && now ? Math.min(seconds, Math.max(0, Math.round((now - onCallSince) / 1000))) : 0;

  return (
    // Esc closes a modal <dialog> by itself; a click on the dialog element outside its content is on the backdrop.
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onPointerDown={(e) => (pressedBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) close();
      }}
      onClose={() => {
        document.documentElement.style.overflow = "";
        openerRef.current?.focus();
      }}
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(1060px,calc(100%-32px))] max-w-none overflow-y-auto overscroll-contain rounded-3xl bg-white text-(--lp-text) shadow-[0_24px_80px_var(--lp-dialog-shadow)] backdrop:bg-(--lp-backdrop)"
    >
      <div className="p-[clamp(20px,3.5vw,36px)]">
        <div className="mb-6 flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-(family-name:--font-inter-tight) text-[clamp(24px,3vw,30px)] font-medium leading-[1.12] tracking-[-0.035em]">
              Get a call from our agent
            </h2>
            <p className="mt-2 max-w-[60ch] text-[15px] leading-[1.55] text-(--lp-muted)">
              Pick an agent, enter your number, and it rings you within seconds. Play the customer — the first minute is
              free.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="-mr-1.5 -mt-1 grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full sm:mr-0 sm:mt-0 sm:h-9 sm:w-9 text-(--lp-icon) outline-none transition hover:bg-(--lp-hover-bg-2) focus-visible:ring-2 focus-visible:ring-(--lp-focus)"
          >
            <LineIcon paths={["M6 6l12 12M18 6L6 18"]} strokeWidth={2} />
          </button>
        </div>

        <form onSubmit={requestCall} className="grid gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] lg:gap-8">
          <fieldset className="min-w-0">
            <legend className="mb-3">
              <StepLabel step={1}>Choose an agent</StepLabel>
            </legend>
            {/* On phones the agents are compact tiles, two across, with the picked one's summary beneath, so the number and the call button fit on the first screen. */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              {agents.map((a) => {
                const selected = a.id === agent.id;
                return (
                  <label
                    key={a.id}
                    className={`relative flex min-w-0 flex-col items-start gap-2.5 rounded-2xl border p-3 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-(--lp-focus) has-[:focus-visible]:ring-offset-2 sm:flex-row sm:gap-3.5 sm:p-4 ${
                      selected
                        ? "border-(--lp-selected) bg-(--lp-selected-bg) shadow-[0_0_0_1px_var(--lp-selected)]"
                        : "border-(--lp-line) bg-white hover:border-(--lp-line-hover)"
                    } ${active ? (selected ? "cursor-default" : "cursor-not-allowed opacity-45") : "cursor-pointer"}`}
                  >
                    <input
                      type="radio"
                      name="agent"
                      value={a.id}
                      checked={selected}
                      disabled={active}
                      onChange={() => setAgentId(a.id)}
                      className="sr-only"
                    />
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition sm:h-11 sm:w-11 ${
                        selected ? "bg-(--lp-selected) text-white" : "bg-(--lp-selected-bg) text-(--lp-selected)"
                      }`}
                      aria-hidden
                    >
                      <LineIcon paths={AGENT_ICONS[a.id]} className="h-[22px] w-[22px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14.5px] font-semibold leading-snug tracking-[-0.01em] text-(--lp-text) [overflow-wrap:anywhere] sm:pr-7 sm:text-[15.5px]">
                        {a.title}
                      </span>
                      <span className="mt-1 hidden text-[13.5px] leading-[1.5] text-(--lp-muted-3) sm:block">{a.summary}</span>
                    </span>
                    <span
                      className={`absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border transition sm:right-4 sm:top-[18px] ${
                        selected ? "border-(--lp-selected) bg-(--lp-selected) text-white" : "border-(--lp-radio-border) bg-white"
                      }`}
                      aria-hidden
                    >
                      {selected ? <LineIcon paths={CHECK_ICON} className="h-3 w-3" strokeWidth={3.5} /> : null}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="mt-3 text-[13.5px] leading-[1.5] text-(--lp-muted-3) sm:hidden">{agent.summary}</p>
          </fieldset>

          <div className="min-w-0 rounded-3xl border border-(--lp-line) bg-(--lp-surface-2) p-5 sm:p-6">
            <label htmlFor="demo-phone" className="mb-3 block">
              <StepLabel step={2}>Your mobile number</StepLabel>
            </label>
            <div className="flex items-stretch overflow-hidden rounded-full border border-(--lp-line-strong) bg-white transition focus-within:border-(--lp-focus) focus-within:ring-4 focus-within:ring-(--lp-focus)/15">
              <span className="grid place-items-center border-r border-(--lp-line) bg-(--lp-surface-2) px-4 text-[15px] text-(--lp-icon)">
                +91
              </span>
              <input
                id="demo-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98765 43210"
                value={number}
                disabled={active}
                onChange={(e) => setNumber(e.target.value.replace(/[^\d\s+]/g, "").slice(0, 16))}
                className="min-w-0 flex-1 bg-white px-4 py-3 text-[16px] tracking-wide outline-none placeholder:text-(--lp-placeholder)"
              />
              {validNumber ? (
                <span className="grid place-items-center pr-4 text-(--lp-selected)" aria-hidden>
                  <LineIcon paths={CHECK_ICON} className="h-4 w-4" strokeWidth={2.5} />
                </span>
              ) : null}
            </div>

            <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-[13.5px] leading-[1.5] text-(--lp-muted-3)">
              <input
                type="checkbox"
                checked={consent}
                disabled={active}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-(--lp-control)"
              />
              <span>
                I agree to get a one-minute AI demo call on this number from {callerId}. The call may be recorded.{" "}
                <a href="/privacy" target="_blank" className="underline">
                  Privacy policy
                </a>
              </span>
            </label>

            {/* Kept mounted during a call, so the next try still has its check. */}
            {turnstile.widget ? <div className={active ? "hidden" : "mt-4"}>{turnstile.widget}</div> : null}

            {/* While a call is on, its progress takes the button's place. */}
            {active ? null : (
              <button
                type="submit"
                disabled={!validNumber || !consent || sending}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-(--lp-cta-bg) px-6 py-3.5 text-[15px] font-medium text-(--lp-cta-text) transition hover:bg-(--lp-cta-hover) disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />
                ) : (
                  <LineIcon paths={PHONE_ICON} className="h-4 w-4" />
                )}
                {sending ? "Starting the call…" : "Call me now"}
              </button>
            )}

            <div ref={statusRef} tabIndex={-1} className={`outline-none ${active ? "mt-5" : "mt-4"}`} aria-live="polite">
              {error ? (
                <p role="alert" className="rounded-2xl bg-(--lp-error-bg) px-4 py-3 text-[14px] leading-[1.5] text-(--lp-error-text)">
                  {error}
                </p>
              ) : call ? (
                <CallProgress
                  status={call.status}
                  number={prettyNumber(digits)}
                  callerId={callerId}
                  business={agent.business}
                  tryThis={agent.tryThis}
                  elapsed={elapsed}
                  limit={seconds}
                  talked={call.seconds}
                  contact={contact}
                />
              ) : (
                <p className="text-[13px] leading-[1.5] text-(--lp-faint-2)">
                  {missing ?? "Indian mobile numbers only. One free demo call per number per day."}
                </p>
              )}
            </div>
          </div>
        </form>
      </div>
    </dialog>
  );
}

function LiveDot() {
  return (
    <span className="relative flex h-3 w-3 shrink-0" aria-hidden>
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-(--lp-live) opacity-60" />
      <span className="relative inline-flex h-3 w-3 rounded-full bg-(--lp-live-strong)" />
    </span>
  );
}

function CallProgress({
  status,
  number,
  callerId,
  business,
  tryThis,
  elapsed,
  limit,
  talked,
  contact,
}: {
  status: CallStatus;
  number: string;
  callerId: string;
  business: string;
  tryThis: string;
  elapsed: number;
  limit: number;
  talked: number | null;
  contact: string;
}) {
  const box = "rounded-2xl px-4 py-3.5 text-[14px] leading-[1.5]";
  if (status === "queued" || status === "dialling") {
    return (
      <div className={`${box} flex items-start gap-3 border border-(--lp-line) bg-white text-(--lp-label)`}>
        <span className="mt-1.5">
          <LiveDot />
        </span>
        <p>
          <strong className="font-semibold">Calling {number}…</strong>
          <br />
          It rings from {callerId}. Please pick up.
        </p>
      </div>
    );
  }
  if (status === "on_call") {
    return (
      <div className={`${box} border border-(--lp-ok-track) bg-(--lp-ok-bg) text-(--lp-ok-text)`}>
        <div className="flex items-center gap-3">
          <LiveDot />
          <p className="min-w-0 flex-1 font-semibold">You&apos;re on the call with Priya from {business}</p>
          <span className="shrink-0 font-mono text-[13.5px] tabular-nums">
            {clock(elapsed)} / {clock(limit)}
          </span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-(--lp-ok-track)">
          <div className="h-1.5 rounded-full bg-(--lp-ok-bar) transition-[width]" style={{ width: `${(elapsed / limit) * 100}%` }} />
        </div>
        <p className="mt-3 text-[13px]">Try saying {tryThis}</p>
      </div>
    );
  }
  if (status === "ended") {
    return (
      <div className={`${box} border border-(--lp-line) bg-white text-(--lp-label)`}>
        <p>
          Call ended{talked ? ` after ${talked} seconds` : ""}. Want to keep talking, or put this agent on your own number?
        </p>
        <a
          href={`mailto:${contact}?subject=${encodeURIComponent("Recharge for more agent time")}`}
          className="mt-2.5 inline-flex rounded-full bg-(--lp-cta-bg) px-4 py-2 text-[13.5px] font-medium text-(--lp-cta-text) transition hover:bg-(--lp-cta-hover)"
        >
          Recharge for more time
        </a>
      </div>
    );
  }
  const message =
    status === "no_answer"
      ? "The call wasn't answered. Check your number and try again."
      : status === "busy"
        ? "Your line was busy. Please try again in a moment."
        : "The call couldn't go through. Please try again in a minute.";
  return <p className={`${box} bg-(--lp-error-bg) text-(--lp-error-text)`}>{message}</p>;
}
