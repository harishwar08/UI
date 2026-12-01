import Link from "next/link";
import type { ReactNode } from "react";

/** Small building blocks shared by the admin pages. */

export function PageHeader({ title, intro, aside }: { title: string; intro?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {intro && <p className="mt-1 max-w-3xl text-sm text-neutral-400">{intro}</p>}
      </div>
      {aside}
    </div>
  );
}

export function Stat({ label, value, sub, tone = "plain", href }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "plain" | "good" | "warn" | "bad"; href?: string }) {
  const ring = { plain: "border-neutral-800", good: "border-emerald-500/30", warn: "border-amber-500/40", bad: "border-red-500/40" }[tone];
  const body = (
    <div className={`h-full rounded-lg border ${ring} bg-neutral-900 p-4`}>
      <div className="text-xs font-medium uppercase tracking-wider text-neutral-400">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-neutral-400">{sub}</div>}
    </div>
  );
  return href ? (
    <Link href={href} className="block rounded-lg transition hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500">
      {body}
    </Link>
  ) : (
    body
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-900">{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-neutral-700 bg-neutral-900 px-4 py-6 text-center text-sm text-neutral-400">{children}</p>;
}

const PILL: Record<string, string> = {
  good: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  warn: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  bad: "bg-red-500/10 text-red-300 border-red-500/30",
  info: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  plain: "bg-neutral-800/40 text-neutral-300 border-neutral-800",
};

export function Pill({ tone = "plain", children }: { tone?: keyof typeof PILL; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${PILL[tone]}`}>{children}</span>;
}

/** The tone for a call's status, as the admin reads it at a glance. */
export function callTone(status: string): keyof typeof PILL {
  if (status === "connected") return "good";
  if (status === "dispatched") return "info";
  if (status === "failed") return "bad";
  return "warn";
}

export const th = "px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wider text-neutral-400";
export const td = "px-4 py-3 align-top";
