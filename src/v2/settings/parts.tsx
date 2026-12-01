"use client";

import { Check, Copy, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { ease, spring } from "../motion";
import { cn } from "../ui/cn";
import { useToast } from "../ui/Toast";

/** Text inputs on the settings pages: a white field with a hairline that darkens on focus. */
export const inputClass =
  "h-9 w-full rounded-lg border border-rf-line bg-rf-card px-3 text-[0.8125rem] text-rf-ink outline-none transition-colors " +
  "placeholder:text-rf-subtle focus:border-rf-line-strong focus:ring-2 focus:ring-rf-brand/15 disabled:bg-rf-tile disabled:text-rf-muted";

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="text-[0.7813rem] font-medium text-rf-ink-2">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {hint && <span className="mt-1 block text-[0.7188rem] text-rf-muted">{hint}</span>}
    </label>
  );
}

/** The reference's empty state: an illustration, a title, one line and two actions, centred. */
export function EmptyState({ icon: Icon, title, body, actions }: { icon: LucideIcon; title: string; body: string; actions?: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...ease.soft, duration: 0.32 }}
      className="flex flex-col items-center px-4 pb-16 pt-[clamp(3rem,12vh,7.5rem)] text-center"
    >
      <EmptyArt icon={Icon} />
      <h3 className="mt-9 text-[1.0625rem] font-medium tracking-[-0.01em] text-rf-ink">{title}</h3>
      <p className="mt-1.5 max-w-[26.25rem] text-[0.8438rem] text-rf-muted">{body}</p>
      {actions && <div className="mt-5 flex items-center gap-2">{actions}</div>}
    </motion.div>
  );
}

/** Stands in for the reference's pixel art: a lucide mark on a stack of soft RepeatFree-blue tiles. */
export function EmptyArt({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden className="relative block size-[5.25rem]">
      <span className="absolute left-2 top-3 size-[3.75rem] rotate-[-8deg] rounded-[0.875rem] bg-rf-brand-softer" />
      <span className="absolute right-1 top-1 size-[3rem] rotate-[10deg] rounded-[0.75rem] bg-rf-brand-soft" />
      <span
        className="absolute inset-x-3 bottom-1 top-4 rounded-[1rem] border border-rf-brand/15 bg-[radial-gradient(circle,rgb(29_79_216/0.16)_1px,transparent_0.075rem)] [background-size:6px_0.375rem]"
      />
      <span className="absolute inset-0 flex items-center justify-center">
        <Icon className="size-9 text-rf-brand" strokeWidth={1.6} />
      </span>
    </span>
  );
}

/** The reference's loading table: grey bars that breathe until the rows arrive. */
export function SkeletonRows({ columns, rows = 3 }: { columns: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className="border-t border-rf-line">
          {Array.from({ length: columns }, (_, c) => (
            <td key={c} className="px-4 py-4">
              <span className={cn("block h-[1.125rem] animate-rf-shimmer rounded-full bg-rf-pill", c === columns - 1 ? "w-20" : "w-[75%]")} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** A white table card with a muted header row, as the reference's lists. */
export function TableCard({ head, children, footer }: { head: string[]; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-rf-line bg-rf-card">
      <div className="rf-scroll overflow-x-auto">
        <table className="w-full min-w-[35rem] text-left text-[0.8125rem]">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={`${h}-${i}`} className="px-4 py-3.5 text-[0.7813rem] font-normal text-rf-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}

export const rowClass = "border-t border-rf-line transition-colors hover:bg-rf-tile/60";
export const cellClass = "px-4 py-3.5 align-middle";

/** A row that fades in place, so added and removed rows don't jump. */
export function MotionRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.tr layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.fast} className={className ?? rowClass}>
      {children}
    </motion.tr>
  );
}

/** A copy icon that turns into a tick for a moment after copying. */
export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      window.setTimeout(() => setDone(false), 1400);
    } catch {
      toast("Couldn't copy. Select the text and copy it instead.", "error");
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className={cn("inline-flex size-6 items-center justify-center rounded-md text-rf-ink-2 transition-colors hover:bg-rf-pill", className)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={done ? "done" : "copy"} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }} transition={ease.fast}>
          {done ? <Check className="size-3.5 text-rf-good" /> : <Copy className="size-3.5" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/** An on/off switch whose knob springs across. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-[1.125rem] w-8 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 disabled:opacity-50",
        checked ? "justify-end bg-rf-brand" : "justify-start bg-rf-line-strong",
      )}
    >
      <motion.span layout transition={spring.pill} className="size-[0.875rem] rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)]" />
    </button>
  );
}

const TONES = {
  good: "bg-rf-good-soft text-rf-good",
  warn: "bg-rf-warn-soft text-rf-warn",
  bad: "bg-rf-bad-soft text-rf-bad",
  muted: "bg-rf-pill text-rf-muted",
  brand: "bg-rf-brand-soft text-rf-brand",
} as const;

export function StatusPill({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return <span className={cn("inline-flex h-[1.375rem] items-center gap-1 rounded-full px-2 text-[0.7188rem] font-medium", TONES[tone])}>{children}</span>;
}

/** Sends JSON and returns the body, throwing the server's error message when it fails. */
export async function sendJson<T>(url: string, method: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Couldn't reach the server. Check your internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
  return data;
}

/** "29 Nov 2026" */
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
