"use client";

import { motion } from "motion/react";
import type { ComponentProps, ReactNode } from "react";

import { spring } from "../../motion";
import { cn } from "../../ui/cn";

/** The reference's black toggle: a white knob that springs across. */
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full px-[0.1875rem] transition-colors duration-200 disabled:opacity-40",
        on ? "justify-end bg-rf-ink" : "justify-start bg-rf-pill-hover",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rf-brand/60",
      )}
    >
      <motion.span layout transition={spring.press} className="block size-[1.125rem] rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)]" />
    </button>
  );
}

/**
 * A slider as in the settings: a grey track filled dark up to a white knob, with an optional word
 * under it ("Balanced", "Quick") or a number box beside it.
 */
export function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  label,
  caption,
  className = "w-[10.5rem]",
  ticks = 0,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label: string;
  caption?: string;
  className?: string;
  ticks?: number;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn("flex flex-col items-center", className)}>
      <div className="relative h-5 w-full">
        <div className="absolute inset-x-0 top-1/2 h-[0.3125rem] -translate-y-1/2 rounded-full bg-rf-pill" />
        <div className="absolute left-0 top-1/2 h-[0.3125rem] -translate-y-1/2 rounded-full bg-rf-subtle" style={{ width: `${pct}%` }} />
        {ticks > 1 &&
          Array.from({ length: ticks }, (_, i) => (
            <span key={i} className="absolute top-[0.9375rem] h-[0.1875rem] w-px bg-rf-line-strong" style={{ left: `${(i / (ticks - 1)) * 100}%` }} />
          ))}
        <span
          className="pointer-events-none absolute top-1/2 size-[1.125rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-rf-line-strong bg-white shadow-[0_1px_3px_rgb(0_0_0/0.12)]"
          style={{ left: `clamp(0.5625rem, ${pct}%, calc(100% - 0.5625rem))` }}
        />
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        />
      </div>
      {caption && <span className="mt-1 text-[0.75rem] text-rf-ink-2">{caption}</span>}
    </div>
  );
}

/** A small rounded number box, as beside "Speaking speed". */
export function NumberBox({ value, onChange, label, min, max, step = 0.01, digits = 2 }: { value: number; onChange: (v: number) => void; label: string; min: number; max: number; step?: number; digits?: number }) {
  return (
    <input
      aria-label={label}
      type="number"
      min={min}
      max={max}
      step={step}
      value={Number(value.toFixed(digits))}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
      }}
      className="h-[1.625rem] w-[3.75rem] rounded-full border border-rf-line-strong bg-rf-card text-center text-[0.7813rem] tabular-nums outline-none [appearance:textfield] focus:border-rf-ink-2 [&::-webkit-inner-spin-button]:appearance-none"
    />
  );
}

/** One settings row: a name and a grey line under it on the left, its control on the right. */
export function SettingRow({ title, hint, badge, children, className }: { title: ReactNode; hint?: ReactNode; badge?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-[3rem] items-center justify-between gap-6 py-3", className)}>
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-[0.8438rem] text-rf-ink">
          {title}
          {badge}
        </p>
        {hint && <p className="mt-0.5 text-[0.7813rem] text-rf-subtle">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

/** A settings group with its heading, divided from the next by a line. */
export function SettingGroup({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="border-b border-rf-line py-7 first:pt-2 last:border-b-0">
      <h3 className="mb-2 text-[0.875rem] font-medium">{title}</h3>
      {children}
    </section>
  );
}

export function Badge({ tone = "grey", children }: { tone?: "grey" | "warn" | "brand"; children: ReactNode }) {
  const tones = { grey: "bg-rf-pill text-rf-ink-2", warn: "bg-rf-warn-soft text-rf-warn", brand: "bg-rf-brand-soft text-rf-brand" };
  return <span className={cn("rounded-full px-2 py-0.5 text-[0.7188rem] font-medium", tones[tone])}>{children}</span>;
}

const FIELD = "w-full rounded-full border border-rf-line bg-rf-card px-3.5 text-[0.8125rem] outline-none transition-colors placeholder:text-rf-subtle focus:border-rf-ink-2";

export function TextInput({ className, invalid, ...rest }: ComponentProps<"input"> & { invalid?: boolean }) {
  return <input {...rest} className={cn(FIELD, "h-9", invalid && "border-rf-bad focus:border-rf-bad", className)} />;
}

export function TextArea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea {...rest} className={cn("w-full rounded-xl border border-rf-line bg-rf-card px-3.5 py-2.5 text-[0.8125rem] leading-relaxed outline-none transition-colors placeholder:text-rf-subtle focus:border-rf-ink-2", className)} />;
}

export function FieldLabel({ children, required, htmlFor, aside }: { children: ReactNode; required?: boolean; htmlFor?: string; aside?: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-center justify-between">
      <label htmlFor={htmlFor} className="text-[0.8125rem] text-rf-ink-2">
        {children}
        {required && <span className="ml-0.5 text-rf-bad">*</span>}
      </label>
      {aside}
    </div>
  );
}
