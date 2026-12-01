"use client";

import type { ReactNode } from "react";

// Copied from components/agents/SettingsSection so the Studio can change without touching the old builder.
export const input =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-ink outline-hidden focus:border-accent";

/** A card in the agent editor, one per part of a section. `action`, such as a switch, sits beside the title. */
export function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
          {hint ? <p className="text-sm text-muted">{hint}</p> : null}
        </div>
        {action ? <div className="shrink-0 pt-0.5">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-3 py-3 sm:grid-cols-[1fr_minmax(0,18rem)] sm:items-center">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      </div>
      <div className="min-w-0 sm:w-full sm:justify-self-end">{children}</div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative ml-auto block h-6 w-11 rounded-full transition disabled:opacity-40 ${checked ? "bg-accent" : "bg-border"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

/** A text box with a character count, which turns red past the limit. */
export function TextArea({
  value,
  onChange,
  max,
  rows = 3,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  max: number;
  rows?: number;
  placeholder?: string;
  label: string;
}) {
  return (
    <div>
      <textarea
        aria-label={label}
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`${input} resize-y leading-relaxed`}
      />
      <p className={`mt-1 text-right text-xs ${value.length > max ? "text-red-700 dark:text-red-300" : "text-muted"}`}>
        {value.length.toLocaleString("en-IN")} / {max.toLocaleString("en-IN")}
      </p>
    </div>
  );
}

export function SmallButton({ children, onClick, disabled, label }: { children: ReactNode; onClick: () => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-foreground transition hover:border-accent disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/** The compiler's warnings about one field, shown under it. */
export function FieldIssues({ issues }: { issues: { message: string }[] }) {
  if (!issues.length) return null;
  return (
    <ul className="space-y-1">
      {issues.map((issue, i) => (
        <li key={i} className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          {issue.message}
        </li>
      ))}
    </ul>
  );
}
