"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../motion";

export type StackSeries = { key: string; label: string; color: string };
export type StackColumn = { key: string; label: string; values: Record<string, number> };

/** Columns of stacked counts (connected / no answer / busy / failed per day) that grow up from the axis. */
export function StackedBars({ columns, series }: { columns: StackColumn[]; series: StackSeries[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const totals = columns.map((c) => series.reduce((s, x) => s + (c.values[x.key] ?? 0), 0));
  const max = Math.max(...totals, 1);
  const labelEvery = Math.max(1, Math.ceil(columns.length / 10));

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-4 text-[0.75rem] text-rf-ink-2">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[0.1875rem]" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
      <div className="relative flex h-[13.75rem] items-end gap-[0.1875rem] border-b border-rf-line" onPointerLeave={() => setHover(null)}>
        {columns.map((c, i) => (
          <div key={c.key} className="relative flex h-full flex-1 flex-col justify-end" onPointerEnter={() => setHover(i)}>
            <motion.div
              className="flex origin-bottom flex-col-reverse overflow-hidden rounded-t-[0.3125rem]"
              style={{ height: `${(totals[i]! / max) * 100}%`, opacity: hover === null || hover === i ? 1 : 0.55 }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.6, delay: i * 0.015, ease: [0.16, 1, 0.3, 1] }}
            >
              {series.map((s) => {
                const v = c.values[s.key] ?? 0;
                return v ? <span key={s.key} style={{ height: `${(v / totals[i]!) * 100}%`, background: s.color }} /> : null;
              })}
            </motion.div>
            <AnimatePresence>
              {hover === i && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={ease.fast}
                  className={`pointer-events-none absolute bottom-full z-10 mb-2 w-max rounded-xl bg-rf-ink px-2.5 py-2 text-[0.7188rem] text-white shadow-rf-pop ${i > columns.length * 0.7 ? "right-0" : "left-0"}`}
                >
                  <p className="mb-1 text-white/60">{c.label}</p>
                  {series.map((s) => (
                    <p key={s.key} className="flex items-center gap-1.5 tabular-nums">
                      <span className="size-2 rounded-[0.125rem]" style={{ background: s.color }} /> {s.label}: {c.values[s.key] ?? 0}
                    </p>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-[0.1875rem] text-[0.6875rem] text-rf-subtle">
        {columns.map((c, i) => (
          <span key={c.key} className="flex-1 truncate text-center">{i % labelEvery === 0 ? c.label : ""}</span>
        ))}
      </div>
    </div>
  );
}
