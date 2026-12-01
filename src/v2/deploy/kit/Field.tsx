"use client";

import { Eye, EyeOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";

import { ease } from "../../motion";
import { cn } from "../../ui/cn";

/** The reference's form inputs: pill fields with a grey hairline that darkens on focus, red when wrong. */
export const inputClass = (invalid = false, extra?: string) =>
  cn(
    "h-9 w-full rounded-full border bg-rf-card px-3.5 text-[0.8125rem] text-rf-ink outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-rf-subtle",
    invalid ? "border-rf-bad focus:shadow-[0_0_0_3px_rgb(194_49_43/0.1)]" : "border-rf-line focus:border-rf-line-strong focus:shadow-[0_0_0_3px_rgb(17_17_17/0.04)]",
    "disabled:bg-rf-tile disabled:text-rf-subtle",
    extra,
  );

export type FieldProps = {
  label?: ReactNode;
  required?: boolean;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  aside?: ReactNode;
  children: (id: string) => ReactNode;
};

/** A labelled field; its hint swaps for the error message, which slides in under it. */
export function Field({ label, required, hint, error, className, aside, children }: FieldProps) {
  const id = useId();
  return (
    <div className={cn("space-y-1.5", className)}>
      {(label || aside) && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          {label && (
            <label htmlFor={id} className="text-[0.7813rem] font-medium text-rf-ink-2">
              {label}
              {required && <span className="ml-0.5 text-rf-bad">*</span>}
            </label>
          )}
          {aside}
        </div>
      )}
      {children(id)}
      <AnimatePresence initial={false} mode="wait">
        {error ? (
          <motion.p key="error" role="alert" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.fast} className="px-0.5 text-[0.7188rem] text-rf-bad">
            {error}
          </motion.p>
        ) : hint ? (
          <motion.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.fast} className="px-0.5 text-[0.7188rem] text-rf-muted">
            {hint}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function TextInput({ invalid, className, ...rest }: { invalid?: boolean } & ComponentProps<"input">) {
  return <input className={inputClass(invalid, className)} {...rest} />;
}

/** A secret field with the reference's eye toggle at its right end. */
export function SecretInput({ invalid, className, ...rest }: { invalid?: boolean } & ComponentProps<"input">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input type={shown ? "text" : "password"} className={inputClass(invalid, cn("pr-10", className))} {...rest} />
      <button
        type="button"
        aria-label={shown ? "Hide" : "Show"}
        onClick={() => setShown((v) => !v)}
        className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-rf-muted hover:bg-rf-pill hover:text-rf-ink"
      >
        {shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      </button>
    </div>
  );
}

export function TextArea({ invalid, className, ...rest }: { invalid?: boolean } & ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-[4.75rem] w-full resize-none rounded-xl border bg-rf-card px-3.5 py-2.5 text-[0.8125rem] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-rf-subtle",
        invalid ? "border-rf-bad" : "border-rf-line focus:border-rf-line-strong focus:shadow-[0_0_0_3px_rgb(17_17_17/0.04)]",
        className,
      )}
      {...rest}
    />
  );
}

/** The reference's black toggle: a knob that springs across. */
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn("relative inline-flex h-[1.125rem] w-8 shrink-0 items-center rounded-full p-[0.125rem] transition-colors duration-150 disabled:opacity-50", on ? "bg-rf-ink" : "bg-rf-line-strong")}
    >
      <motion.span layout transition={{ type: "spring", stiffness: 600, damping: 34 }} className={cn("size-[0.875rem] rounded-full bg-white shadow-sm", on && "ml-auto")} />
    </button>
  );
}

/** A square checkbox, black when ticked, as "I've generated an API key". */
export function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-rf-tile px-3 py-2.5 text-[0.7813rem] text-rf-ink-2 transition-colors hover:bg-rf-tile-hover">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-rf-ink" />
      {children}
    </label>
  );
}
