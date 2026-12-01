"use client";

import { ArrowDown } from "lucide-react";
import { motion } from "motion/react";
import { Fragment } from "react";

import { Card } from "../../analytics/kit";
import { percent, type Tally } from "./stats";

type Step = { label: string; value: number; color: string; drop?: string };

/** "From call to visit": this month's calls narrowing to pickups, interest and visits booked. */
export function Funnel({ month }: { month: Tally }) {
  const steps: Step[] = [
    { label: "Calls made", value: month.calls, color: "#0f2f8a" },
    { label: "Connected", value: month.connected, color: "var(--color-rf-brand)", drop: `${percent(month.connected, month.calls)}% picked up` },
    { label: "Interested", value: month.interested, color: "#6f8fe8", drop: `${percent(month.interested, month.connected)}% of pickups` },
    { label: "Visit booked", value: month.visits, color: "#d6246e", drop: `${percent(month.visits, month.interested)}% of interested` },
  ];
  const widest = Math.max(month.calls, 1);

  return (
    <Card className="flex h-full flex-col p-5">
      <h2 className="text-[0.9375rem] font-medium">From call to visit</h2>
      <p className="mt-0.5 text-[0.8125rem] text-rf-muted">This month, step by step</p>

      <ol className="mt-6 flex flex-1 flex-col">
        {steps.map((s, i) => (
          <Fragment key={s.label}>
            {s.drop && (
              <li aria-hidden className="flex items-center gap-1.5 py-1.5 pl-1 text-[0.7188rem] text-rf-muted">
                <ArrowDown className="size-3" /> {s.drop}
              </li>
            )}
            <li>
              <div className="flex items-baseline justify-between text-[0.8125rem]">
                <span className="text-rf-ink-2">{s.label}</span>
                <span className="text-[1.0625rem] font-medium tabular-nums text-rf-ink">{s.value}</span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-rf-tile">
                <motion.span
                  className="block h-full origin-left rounded-full"
                  style={{ width: `${(s.value / widest) * 100}%`, background: s.color }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.7, delay: 0.1 + i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
            </li>
          </Fragment>
        ))}
      </ol>

      <p className="mt-5 border-t border-rf-line pt-4 text-[0.8125rem] text-rf-muted">
        {month.calls === 0 ? (
          "Numbers appear once your agents start calling."
        ) : (
          <>
            <span className="font-medium text-rf-ink">{percent(month.visits, month.calls)}%</span> of calls ended in a booked visit
          </>
        )}
      </p>
    </Card>
  );
}
