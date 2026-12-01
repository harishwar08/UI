"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { NO_TURNSTILE_TOKEN, useTurnstile } from "@/components/ui/useTurnstile";
import { CONTACT } from "@/landing/content";
import { AGENT_JOBS, BUSINESS_TYPES, CALL_VOLUMES, LANGUAGES, NOTES_MAX, OTHER, OTHER_MAX } from "@/landing/setup-request/questions";

/**
 * "Contact us for setup and a special discount": a dialog with a few questions about the
 * visitor's business. It posts to /api/setup-request, which saves it and emails us.
 *
 * The header and the send button stay put while the questions scroll between them, so the button
 * is always in sight however long the form runs on a small screen.
 */

const OPEN_EVENT = "setup-request:open";

const FIELD_BASE = "w-full rounded-xl border bg-white px-4 text-[16px] outline-none transition placeholder:text-(--lp-placeholder)";
const FIELD_OK = "border-(--lp-line-strong) hover:border-(--lp-line-hover) focus:border-(--lp-focus) focus:ring-4 focus:ring-(--lp-focus)/15";
const FIELD_ERROR = "border-(--lp-error-text) focus:ring-4 focus:ring-(--lp-error-text)/15";
const FIELD = `${FIELD_BASE} ${FIELD_OK}`;
// Inputs, dropdowns and the number field share one height, so the two columns line up.
const CONTROL = `${FIELD} h-12`;
const ERROR_TEXT = "mt-1.5 text-[13.5px] leading-[1.4] text-(--lp-error-text)";
const LABEL = "mb-2 block text-sm font-semibold text-(--lp-label)";
const GUTTER = "px-[clamp(20px,3.5vw,36px)]";
/** Notes show a count once they near the limit. */
const NOTES_COUNT_FROM = NOTES_MAX - 200;

const CLOSE_ICON = ["M6 6l12 12M18 6L6 18"];
const CHECK_ICON = ["M5 12.5l4.5 4.5L19 7.5"];
const CHEVRON_ICON = ["M6 9l6 6 6-6"];

/** Opens the setup request dialog from anywhere on the page. */
export function SetupRequestButton({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={className}
      onClick={(e) => window.dispatchEvent(new CustomEvent<HTMLElement>(OPEN_EVENT, { detail: e.currentTarget }))}
    >
      {children}
    </button>
  );
}

function LineIcon({ paths, className = "h-5 w-5", strokeWidth = 2 }: { paths: string[]; className?: string; strokeWidth?: number }) {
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

/** A numbered group of questions, numbered like the steps in the demo call dialog. */
function Section({ step, title, tag, hint, children }: { step: number; title: string; tag?: string; hint?: string; children: ReactNode }) {
  return (
    <section className="grid gap-5">
      <div>
        <h3 className="flex items-center gap-2.5 text-[15.5px] font-semibold tracking-[-0.01em] text-(--lp-text)">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-(--lp-selected) text-[12px] font-semibold text-white" aria-hidden>
            {step}
          </span>
          {title}
          {tag ? <span className="rounded-full bg-(--lp-wash-alt) px-2.5 py-0.5 text-[12.5px] font-medium text-(--lp-faint-2)">{tag}</span> : null}
        </h3>
        {hint ? <p className="mt-1.5 pl-[34px] text-[14px] leading-[1.5] text-(--lp-muted)">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Each option's height (min-h-11) and the list's most (max-h-72), to tell whether it fits below the button. */
const OPTION_HEIGHT = 44;
const LIST_MAX = 288;
const LIST_GAP = 8;

/** The nearest ancestor that scrolls: the dialog's question area. */
function scrollArea(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/**
 * Our own dropdown, since a native select opens the system's plain list, which looks out of place
 * in the dialog. It follows the select-only combobox pattern: focus stays on the button, the arrow
 * keys, Home, End and typed letters move through the options, Enter picks one and Esc closes the
 * list without closing the dialog.
 */
function Dropdown({
  id,
  labelId,
  value,
  options,
  required,
  invalid,
  describedBy,
  onChange,
}: {
  id: string;
  labelId: string;
  value: string;
  options: string[];
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onChange: (next: string) => void;
}) {
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /** Opens upward only when the questions can't scroll far enough to fit the list below the button. */
  const [up, setUp] = useState(false);
  const picked = Math.max(0, options.indexOf(value));

  function show(index: number) {
    const button = buttonRef.current;
    const area = scrollArea(button);
    if (button && area) {
      const b = button.getBoundingClientRect();
      const a = area.getBoundingClientRect();
      const height = Math.min(options.length * OPTION_HEIGHT + 12, LIST_MAX) + LIST_GAP;
      const roomBelow = a.bottom - b.bottom + (area.scrollHeight - area.scrollTop - area.clientHeight);
      setUp(roomBelow < height && b.top - a.top >= height);
    }
    // Safari doesn't focus a button on click, and the keys only reach a focused one.
    button?.focus();
    setActive(index);
    setOpen(true);
  }

  function choose(option: string) {
    // An optional question goes back to no answer when its pick is chosen again.
    onChange(!required && option === value ? "" : option);
    setOpen(false);
  }

  /** Letters jump to the option starting with them; the same letter again steps to the next one. */
  function typeAhead(key: string) {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at < 600 ? t.text + key.toLowerCase() : key.toLowerCase();
    t.at = now;
    const from = open ? active : picked;
    const start = t.text.length === 1 ? from + 1 : from;
    const match = options.map((_, i) => (start + i) % options.length).find((i) => options[i].toLowerCase().startsWith(t.text));
    if (match === undefined) return;
    if (open) setActive(match);
    else show(match);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const last = options.length - 1;
    const letter = e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show(picked);
      } else if (letter) typeAhead(e.key);
      return;
    }
    const moves: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape") {
      // Stops the Esc from also closing the dialog.
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "Tab") setOpen(false);
    else if (letter) typeAhead(e.key);
  }

  // Bring the whole list into view in the question area when it opens.
  useLayoutEffect(() => {
    const button = buttonRef.current;
    const list = listRef.current;
    const area = scrollArea(button);
    if (!open || !button || !list || !area) return;
    const b = button.getBoundingClientRect();
    const a = area.getBoundingClientRect();
    // offsetHeight, not the list's own box, which is still scaled down by the opening animation.
    const top = up ? b.top - LIST_GAP - list.offsetHeight : b.bottom + LIST_GAP;
    const bottom = top + list.offsetHeight;
    if (bottom > a.bottom) area.scrollTop += bottom - a.bottom + 12;
    else if (top < a.top) area.scrollTop -= a.top - top + 12;
  }, [open, up]);

  // Keep the highlighted option in sight inside a list long enough to scroll.
  useLayoutEffect(() => {
    const list = listRef.current;
    const option = list?.children[active] as HTMLElement | undefined;
    if (!open || !list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop - 6;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight + 6;
    }
  }, [open, active]);

  // A press anywhere else closes it (blur alone misses Safari, where the button may never take focus).
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!buttonRef.current?.parentElement?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => (open ? setOpen(false) : show(picked))}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className={`${FIELD_BASE} ${invalid ? FIELD_ERROR : FIELD_OK} flex h-12 cursor-pointer items-center justify-between gap-3 text-left`}
      >
        <span className={`truncate ${value ? "text-(--lp-text)" : "text-(--lp-placeholder)"}`}>{value || "Pick one"}</span>
        <LineIcon paths={CHEVRON_ICON} className={`h-4 w-4 shrink-0 text-(--lp-icon) transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          // Keeps focus on the button while an option is pressed.
          onPointerDown={(e) => e.preventDefault()}
          className={`absolute inset-x-0 z-10 max-h-72 overflow-y-auto overscroll-contain rounded-2xl border border-(--lp-line) bg-white p-1.5 shadow-[0_18px_48px_rgb(10_20_60/0.16),0_2px_6px_rgb(10_20_60/0.06)] transition duration-150 ease-out starting:scale-[0.97] starting:opacity-0 motion-reduce:transition-none [scrollbar-width:thin] ${
            up ? "bottom-full mb-2 origin-bottom" : "top-full mt-2 origin-top"
          }`}
        >
          {options.map((option, i) => {
            const selected = option === value;
            return (
              <li
                key={option}
                id={optionId(i)}
                role="option"
                aria-selected={selected}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(option)}
                className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 text-[15px] ${
                  i === active ? "bg-(--lp-brand-tint)" : ""
                } ${selected ? "font-medium text-(--lp-selected)" : "text-(--lp-text)"}`}
              >
                {option}
                {selected ? <LineIcon paths={CHECK_ICON} className="h-4 w-4 shrink-0" strokeWidth={2.5} /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Toggle chips over checkboxes, for the questions that take several answers. With `other`, an
 * "Other" chip ends the row and opens a box for the visitor's own answer.
 */
function Chips({
  legend,
  options,
  picked,
  onChange,
  other,
}: {
  legend: string;
  options: string[];
  picked: string[];
  onChange: (next: string[]) => void;
  other?: { label: string; placeholder: string; value: string; onChange: (next: string) => void };
}) {
  const otherRef = useRef<HTMLInputElement>(null);
  const otherOn = picked.includes(OTHER);

  function toggle(option: string, on: boolean) {
    onChange(on ? picked.filter((p) => p !== option) : [...picked, option]);
    // Picking Other opens its box, ready to type in.
    if (option === OTHER && !on) requestAnimationFrame(() => otherRef.current?.focus());
  }

  return (
    <fieldset className="min-w-0">
      <legend className={LABEL}>
        {legend}
        <span className="ml-1.5 font-normal text-(--lp-faint-2)">Pick any</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {(other ? [...options, OTHER] : options).map((option) => {
          const on = picked.includes(option);
          return (
            // The weight stays the same when picked, so a chip never changes width and the row doesn't jump.
            // `relative` keeps the hidden checkbox inside its chip; positioned against the dialog, focusing it
            // scrolled the whole dialog and pushed the header out of sight.
            <label
              key={option}
              className={`relative inline-flex min-h-10 cursor-pointer select-none items-center gap-2 rounded-full border py-2 pl-2.5 pr-3.5 text-[14.5px] transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-(--lp-focus) has-[:focus-visible]:ring-offset-2 ${
                on
                  ? "border-(--lp-selected) bg-(--lp-selected-bg) text-(--lp-selected)"
                  : "border-(--lp-line-strong) bg-white text-(--lp-text) hover:border-(--lp-line-hover) hover:bg-(--lp-chip2-hover-bg)"
              }`}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => toggle(option, on)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border transition ${
                  on ? "border-(--lp-selected) bg-(--lp-selected) text-white" : "border-(--lp-radio-border) bg-white"
                }`}
              >
                {on ? <LineIcon paths={CHECK_ICON} className="h-3 w-3" strokeWidth={3.5} /> : null}
              </span>
              {option}
            </label>
          );
        })}
      </div>
      {other && otherOn ? (
        <input
          ref={otherRef}
          aria-label={other.label}
          maxLength={OTHER_MAX}
          placeholder={other.placeholder}
          value={other.value}
          onChange={(e) => other.onChange(e.target.value)}
          className={`${CONTROL} mt-3 transition duration-150 starting:-translate-y-1 starting:opacity-0 motion-reduce:transition-none`}
        />
      ) : null}
    </fieldset>
  );
}

export function SetupRequestDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  /** Where focus goes back to when the dialog closes. */
  const openerRef = useRef<HTMLElement | null>(null);
  /** Takes focus once the request is sent, since the form goes away. */
  const doneRef = useRef<HTMLDivElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  // A press that starts inside the dialog and ends on the backdrop isn't a backdrop click.
  const pressedBackdrop = useRef(false);
  const titleId = useId();
  const id = useId();

  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [callsPerMonth, setCallsPerMonth] = useState("");
  const [wants, setWants] = useState<string[]>([]);
  /** The visitor's own answer behind the "Other" chip; kept while unpicked, but only sent while picked. */
  const [wantsOther, setWantsOther] = useState("");
  const [languages, setLanguages] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  /** The number is checked once the visitor leaves the field or sends, not while they type. */
  const [checkNumber, setCheckNumber] = useState(false);
  /** The business type, a dropdown the browser can't check, is checked once the visitor sends. */
  const [checkType, setCheckType] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const turnstile = useTurnstile("setup_request");

  const digits = number.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  const validNumber = /^[6-9]\d{9}$/.test(digits);
  const numberError = checkNumber && !validNumber;
  const typeError = checkType && !businessType;

  useEffect(() => {
    const listener = (event: Event) => {
      const dialog = dialogRef.current;
      if (!dialog || dialog.open) return;
      openerRef.current = (event as CustomEvent<HTMLElement>).detail ?? null;
      dialog.showModal();
      document.documentElement.style.overflow = "hidden";
    };
    window.addEventListener(OPEN_EVENT, listener);
    return () => window.removeEventListener(OPEN_EVENT, listener);
  }, []);

  function close() {
    dialogRef.current?.close();
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    // The browser checks the required text fields; the number and the business type need our own check.
    if (!validNumber || !businessType) {
      setCheckNumber(true);
      setCheckType(true);
      if (validNumber) document.getElementById(`${id}-type`)?.focus();
      else phoneRef.current?.focus();
      return;
    }
    setSending(true);
    setError(null);
    try {
      const turnstileToken = await turnstile.getToken();
      if (turnstileToken === null) throw new Error(NO_TURNSTILE_TOKEN);
      const res = await fetch("/api/setup-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone: `+91${digits}`,
          email,
          businessName,
          businessType,
          callsPerMonth,
          wants,
          wantsOther: wants.includes(OTHER) ? wantsOther : "",
          languages,
          notes,
          turnstileToken,
        }),
      });
      turnstile.reset();
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !body?.ok) throw new Error(body?.error ?? `We couldn't send your request. Please write to ${CONTACT}.`);
      setSent(true);
      requestAnimationFrame(() => doneRef.current?.focus());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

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
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(760px,calc(100%-32px))] max-w-none overflow-hidden rounded-3xl bg-white text-(--lp-text) shadow-[0_24px_80px_var(--lp-dialog-shadow)] backdrop:bg-(--lp-backdrop)"
    >
      {/* The flex column lives inside the dialog: display:flex on the <dialog> itself would show it while closed. */}
      <div className="flex max-h-[calc(100dvh-32px)] flex-col">
        <header className={`flex shrink-0 items-start gap-4 pb-5 pt-[clamp(20px,3.5vw,32px)] ${GUTTER} ${sent ? "" : "border-b border-(--lp-line)"}`}>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-(family-name:--font-inter-tight) text-[clamp(24px,3vw,30px)] font-medium leading-[1.12] tracking-[-0.035em]">
              Set it up for your business
            </h2>
            {sent ? null : (
              <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.55] text-(--lp-muted)">
                Tell us a little about your business. We&apos;ll call you to plan the setup and share your special discount.
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="-mr-1.5 -mt-1 grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full text-(--lp-icon) outline-none transition hover:bg-(--lp-hover-bg-2) focus-visible:ring-2 focus-visible:ring-(--lp-focus) sm:mr-0 sm:mt-0 sm:h-9 sm:w-9"
          >
            <LineIcon paths={CLOSE_ICON} />
          </button>
        </header>

        {sent ? (
          <div ref={doneRef} tabIndex={-1} aria-live="polite" className={`overflow-y-auto pb-[clamp(28px,4vw,40px)] pt-4 text-center outline-none ${GUTTER}`}>
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-(--lp-selected-bg) text-(--lp-selected)">
              <LineIcon paths={CHECK_ICON} className="h-7 w-7" strokeWidth={2.5} />
            </span>
            <p className="mt-5 text-[20px] font-semibold tracking-[-0.02em] text-(--lp-text)">Thanks, {name.trim().split(/\s+/)[0]}! We have your request.</p>
            <p className="mx-auto mt-2 max-w-[44ch] text-[15px] leading-[1.6] text-(--lp-body)">
              We&apos;ll call you on +91 {digits.slice(0, 5)} {digits.slice(5)} soon.
            </p>
            <button
              type="button"
              onClick={close}
              className="mt-6 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-(--lp-cta-bg) px-8 text-[15px] font-medium text-(--lp-cta-text) transition hover:bg-(--lp-cta-hover)"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={send} className="flex min-h-0 flex-1 flex-col">
            <div className={`relative grid min-h-0 flex-1 gap-8 overflow-y-auto overscroll-contain py-6 [scrollbar-width:thin] ${GUTTER}`}>
              <Section step={1} title="About you and your business">
                <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${id}-name`} className={LABEL}>
                      Your name
                    </label>
                    <input id={`${id}-name`} required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={CONTROL} />
                  </div>
                  <div>
                    <label htmlFor={`${id}-phone`} className={LABEL}>
                      Mobile or WhatsApp number
                    </label>
                    <div
                      className={`flex h-12 items-stretch overflow-hidden rounded-xl border bg-white transition focus-within:ring-4 ${
                        numberError
                          ? "border-(--lp-error-text) focus-within:ring-(--lp-error-text)/15"
                          : "border-(--lp-line-strong) hover:border-(--lp-line-hover) focus-within:border-(--lp-focus) focus-within:ring-(--lp-focus)/15"
                      }`}
                    >
                      <span className="grid place-items-center border-r border-(--lp-line) bg-(--lp-surface-2) px-3.5 text-[15px] text-(--lp-icon)">+91</span>
                      <input
                        ref={phoneRef}
                        id={`${id}-phone`}
                        type="tel"
                        required
                        inputMode="numeric"
                        autoComplete="tel-national"
                        placeholder="98765 43210"
                        aria-invalid={numberError}
                        aria-describedby={numberError ? `${id}-phone-error` : undefined}
                        value={number}
                        onChange={(e) => setNumber(e.target.value.replace(/[^\d\s+]/g, "").slice(0, 16))}
                        onBlur={() => setCheckNumber(number.trim() !== "")}
                        // w-0: an input's own default width, plus the tick, pushed the form 17px wider than a phone.
                        className="w-0 min-w-0 flex-1 bg-white px-4 text-[16px] tracking-wide outline-none placeholder:text-(--lp-placeholder)"
                      />
                      {validNumber ? (
                        <span className="grid place-items-center pr-4 text-(--lp-selected)" aria-hidden>
                          <LineIcon paths={CHECK_ICON} className="h-4 w-4" strokeWidth={2.5} />
                        </span>
                      ) : null}
                    </div>
                    {numberError ? (
                      <p id={`${id}-phone-error`} className={ERROR_TEXT}>
                        Enter a 10-digit mobile number.
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <label htmlFor={`${id}-business`} className={LABEL}>
                      Business name
                    </label>
                    <input
                      id={`${id}-business`}
                      required
                      maxLength={120}
                      autoComplete="organization"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      className={CONTROL}
                    />
                  </div>
                  <div>
                    <label id={`${id}-type-label`} htmlFor={`${id}-type`} className={LABEL}>
                      Type of business
                    </label>
                    <Dropdown
                      id={`${id}-type`}
                      labelId={`${id}-type-label`}
                      required
                      invalid={typeError}
                      describedBy={typeError ? `${id}-type-error` : undefined}
                      value={businessType}
                      options={BUSINESS_TYPES}
                      onChange={setBusinessType}
                    />
                    {typeError ? (
                      <p id={`${id}-type-error`} className={ERROR_TEXT}>
                        Pick your type of business.
                      </p>
                    ) : null}
                  </div>
                </div>
              </Section>

              <Section step={2} title="Help us prepare" tag="Optional" hint="Answer what you can. It helps us plan your call.">
                <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${id}-email`} className={LABEL}>
                      Email
                    </label>
                    <input
                      id={`${id}-email`}
                      type="email"
                      maxLength={120}
                      autoComplete="email"
                      placeholder="you@business.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={CONTROL}
                    />
                  </div>
                  <div>
                    <label id={`${id}-volume-label`} htmlFor={`${id}-volume`} className={LABEL}>
                      Calls a month
                    </label>
                    <Dropdown id={`${id}-volume`} labelId={`${id}-volume-label`} value={callsPerMonth} options={CALL_VOLUMES} onChange={setCallsPerMonth} />
                  </div>
                </div>

                <Chips
                  legend="What should the agent do?"
                  options={AGENT_JOBS}
                  picked={wants}
                  onChange={setWants}
                  other={{
                    label: "What else should the agent do?",
                    placeholder: "Tell us what else, e.g. remind customers about payments",
                    value: wantsOther,
                    onChange: setWantsOther,
                  }}
                />
                <Chips legend="Languages your customers speak" options={LANGUAGES} picked={languages} onChange={setLanguages} />

                <div>
                  <label htmlFor={`${id}-notes`} className={LABEL}>
                    Anything else we should know?
                  </label>
                  <textarea
                    id={`${id}-notes`}
                    rows={3}
                    maxLength={NOTES_MAX}
                    placeholder="Where your leads come from, the hours you get most calls, the tools you use…"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className={`${FIELD} min-h-24 resize-y py-3 leading-[1.5]`}
                  />
                  {notes.length >= NOTES_COUNT_FROM ? (
                    <p className="mt-1.5 text-right text-[12.5px] tabular-nums text-(--lp-faint-2)">
                      {notes.length} / {NOTES_MAX}
                    </p>
                  ) : null}
                </div>
              </Section>
            </div>

            <footer className={`shrink-0 border-t border-(--lp-line) bg-white py-4 ${GUTTER}`}>
              {turnstile.widget ? <div className="mb-3">{turnstile.widget}</div> : null}
              {error ? (
                <p role="alert" className="mb-3 rounded-xl bg-(--lp-error-bg) px-4 py-2.5 text-[14px] leading-[1.5] text-(--lp-error-text)">
                  {error}
                </p>
              ) : null}
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <p className="text-[13px] leading-[1.5] text-(--lp-faint-2)">
                  We only use these details to call you about the setup.{" "}
                  <a href="/privacy" target="_blank" className="whitespace-nowrap underline hover:text-(--lp-text)">
                    Privacy policy
                  </a>
                </p>
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-(--lp-cta-bg) px-7 text-[15px] font-medium text-(--lp-cta-text) shadow-(--lp-brand-shadow) transition hover:bg-(--lp-cta-hover) focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-(--lp-brand) disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden /> : null}
                  {sending ? "Sending…" : "Send request"}
                </button>
              </div>
            </footer>
          </form>
        )}
      </div>
    </dialog>
  );
}
