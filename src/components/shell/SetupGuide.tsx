"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { TopBarIcon, TopBarMenu } from "@/components/shell/TopBarMenu";
import { useTopBarPart } from "@/components/shell/useTopBarPart";
import type { SetupStep } from "@/lib/data/topbar";

/**
 * The steps from sign-up to calls going out, ticked off from what the business has done. Checked
 * again on every page change; it leaves the bar once every step is done.
 */
export function SetupGuide() {
  const pathname = usePathname();
  const { data, reload } = useTopBarPart<{ steps: SetupStep[] }>("setup", { key: pathname });
  const steps = data?.steps ?? [];
  const done = steps.filter((s) => s.done).length;
  if (data && done === steps.length) return null;

  const next = steps.find((s) => !s.done);
  const label = data ? `Setup guide, ${done} of ${steps.length} done` : "Setup guide";

  return (
    <TopBarMenu
      label={label}
      onOpen={() => void reload()}
      panelClassName="sm:w-96"
      trigger={
        <>
          <TopBarIcon>
            <circle cx="12" cy="12" r="9" />
            <path d="m15.5 8.5-2 5-5 2 2-5z" />
          </TopBarIcon>
          {data ? <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-surface" aria-hidden="true" /> : null}
        </>
      }
    >
      {(close) => (
        <div className="p-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold text-ink">Get your agent calling</p>
            <p className="text-xs tabular-nums text-muted">
              {done} of {steps.length || 6} done
            </p>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-background" aria-hidden="true">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${steps.length ? (done / steps.length) * 100 : 0}%` }} />
          </div>
          <ol className="mt-4 space-y-1">
            {steps.map((step, index) => {
              const isNext = step === next;
              return (
                <li key={step.key}>
                  <Link
                    href={step.href}
                    onClick={close}
                    className={`flex items-start gap-3 rounded-xl px-3 py-2.5 transition ${isNext ? "bg-accent-soft" : "hover:bg-background"}`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        step.done ? "bg-accent text-surface" : isNext ? "border-2 border-accent text-accent" : "border border-border text-muted"
                      }`}
                    >
                      {step.done ? (
                        <TopBarIcon size={14}>
                          <path d="m5 12 5 5 9-10" />
                        </TopBarIcon>
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm font-semibold ${step.done ? "text-muted" : "text-ink"}`}>
                        {step.label}
                        {step.done ? <span className="sr-only"> (done)</span> : null}
                      </span>
                      {step.done ? null : <span className="block text-sm text-muted">{step.detail}</span>}
                    </span>
                    {isNext ? <span className="mt-0.5 shrink-0 text-sm font-semibold text-accent">Start →</span> : null}
                  </Link>
                </li>
              );
            })}
          </ol>
          {!data ? <p className="py-6 text-center text-sm text-muted">Loading…</p> : null}
        </div>
      )}
    </TopBarMenu>
  );
}
