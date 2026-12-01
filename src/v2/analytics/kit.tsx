"use client";

import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ease, rise } from "../motion";
import { cn } from "../ui/cn";

/** A grey loading bar that breathes, as the reference's skeleton rows. */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-rf-shimmer rounded-full bg-rf-pill", className)} />;
}

const TONES = {
  brand: "text-rf-brand bg-rf-brand-soft",
  muted: "text-rf-subtle bg-rf-tile",
  good: "text-rf-good bg-rf-good-soft",
  warn: "text-rf-warn bg-rf-warn-soft",
  pink: "text-[#b4236b] bg-[#fcebf3]",
} as const;

export type Tone = keyof typeof TONES;

/**
 * The reference's centred empty state: an illustration (here a lucide mark on a soft tile), a
 * title, a line of help and two pill buttons, rising in when it appears.
 */
export function EmptyState({
  icon: Icon,
  tone = "brand",
  title,
  text,
  actions,
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  text?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <motion.div initial="hidden" animate="show" className={cn("flex flex-col items-center px-6 py-14 text-center", className)}>
      <motion.span variants={rise} custom={0} className={cn("mb-7 flex size-[4.25rem] items-center justify-center rounded-[1.125rem]", TONES[tone])}>
        <Icon className="size-9" strokeWidth={1.5} />
      </motion.span>
      <motion.h2 variants={rise} custom={1} className="text-[1.0625rem] font-medium tracking-[-0.01em] text-rf-ink">
        {title}
      </motion.h2>
      {text && (
        <motion.p variants={rise} custom={2} className="mt-2 max-w-[35rem] text-[0.8125rem] leading-relaxed text-rf-ink-2">
          {text}
        </motion.p>
      )}
      {actions && (
        <motion.div variants={rise} custom={3} className="mt-6 flex items-center gap-2.5">
          {actions}
        </motion.div>
      )}
    </motion.div>
  );
}

/** Closes when the pointer goes down outside `ref` or Esc is pressed. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

/** A white floating card under its trigger that scales in from the top. */
export function PopPanel({ open, align = "left", className, children }: { open: boolean; align?: "left" | "right"; className?: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -2, scale: 0.99, transition: ease.fast }}
          transition={ease.soft}
          style={{ transformOrigin: align === "left" ? "top left" : "top right" }}
          className={cn("absolute top-full z-40 mt-2 rounded-2xl border border-rf-line bg-rf-card p-1.5 shadow-rf-pop", align === "left" ? "left-0" : "right-0", className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export type Option<T extends string> = { value: T; label: string };

/** The reference's select: an outlined pill with a chevron; its menu ticks the current choice. */
export function SelectMenu<T extends string>({
  value,
  options,
  onChange,
  align = "right",
  className,
  label,
}: {
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  align?: "left" | "right";
  className?: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const current = options.find((o) => o.value === value);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-9 items-center justify-between gap-3 rounded-full border border-rf-line bg-rf-card pl-3.5 pr-3 text-[0.8125rem] text-rf-ink transition-colors hover:border-rf-line-strong",
          className,
        )}
      >
        {current?.label}
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={ease.fast}>
          <ChevronDown className="size-4 text-rf-muted" />
        </motion.span>
      </button>
      <PopPanel open={open} align={align} className="min-w-[9.375rem]">
        <ul role="listbox" aria-label={label}>
          {options.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className="flex h-9 w-full items-center justify-between gap-6 rounded-xl px-2.5 text-left text-[0.8125rem] text-rf-ink transition-colors hover:bg-rf-tile-hover"
              >
                {o.label}
                {o.value === value && <Check className="size-4" />}
              </button>
            </li>
          ))}
        </ul>
      </PopPanel>
    </div>
  );
}

/** A white rounded panel with a soft border: the reference's chart and table cards. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("rounded-[1.125rem] border border-rf-line bg-rf-card", className)}>{children}</section>;
}

/** True for a moment after mount or whenever `key` changes: the skeleton beat the reference shows. */
export function useBriefLoading(key: string, ms = 520): boolean {
  const [loadingKey, setLoadingKey] = useState<string | null>(key);
  useEffect(() => {
    setLoadingKey(key);
    const t = window.setTimeout(() => setLoadingKey(null), ms);
    return () => window.clearTimeout(t);
  }, [key, ms]);
  return loadingKey === key;
}
