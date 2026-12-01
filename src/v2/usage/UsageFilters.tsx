"use client";

import { Calendar, Check, ChevronDown, RotateCw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { UsageRangeKey } from "@/lib/data/usage";

// The presets lib/data/usage understands (kept here: that module is server only).
const PRESETS: { key: Exclude<UsageRangeKey, "custom">; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "month", label: "This month" },
];

import { ease, pop } from "../motion";
import { Button, IconButton } from "../ui/Button";
import { cn } from "../ui/cn";

export type Granularity = "auto" | "day" | "week";
const GRANULARITIES: { value: Granularity; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
];

const LONG = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export const longDay = (day: string) => LONG.format(new Date(`${day}T00:00:00Z`));

/** Closes a popover on an outside click or Esc. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

const popClass = "absolute right-0 top-full z-40 mt-1.5 rounded-xl border border-rf-line bg-rf-card p-1 shadow-rf-pop";

function GranularitySelect({ value, onChange }: { value: Granularity; onChange: (g: Granularity) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-9 w-[10rem] items-center justify-between rounded-full border border-rf-line bg-rf-card pl-3.5 pr-3 text-[0.8125rem] text-rf-ink transition-colors hover:bg-rf-tile"
      >
        {GRANULARITIES.find((g) => g.value === value)?.label}
        <ChevronDown className={cn("size-3.5 text-rf-muted transition-transform duration-150", open && "rotate-180")} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul role="listbox" variants={pop} initial="hidden" animate="show" exit="exit" className={cn(popClass, "w-[10rem] origin-top")}>
            {GRANULARITIES.map((g) => (
              <li key={g.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={g.value === value}
                  onClick={() => {
                    onChange(g.value);
                    setOpen(false);
                  }}
                  className="flex h-8 w-full items-center justify-between rounded-lg px-2.5 text-[0.8125rem] text-rf-ink-2 hover:bg-rf-tile"
                >
                  {g.label}
                  {g.value === value && <Check className="size-3.5 text-rf-brand" />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

type RangeProps = { range: { key: UsageRangeKey; from: string; to: string }; today: string; onPick: (params: Record<string, string>) => void };

function RangePicker({ range, today, onPick }: RangeProps) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const ref = useDismiss(open, () => setOpen(false));

  function choose(params: Record<string, string>) {
    setOpen(false);
    onPick(params);
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-9 items-center gap-2 rounded-full border border-rf-line bg-rf-card px-3.5 text-[0.8125rem] text-rf-ink transition-colors hover:bg-rf-tile"
      >
        <Calendar className="size-3.5 text-rf-ink-2" />
        {longDay(range.from)} - {longDay(range.to)}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div variants={pop} initial="hidden" animate="show" exit="exit" className={cn(popClass, "w-[17.5rem] origin-top-right p-2")}>
            <div className="grid grid-cols-2 gap-1">
              {PRESETS.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => choose({ range: r.key })}
                  className={cn(
                    "h-8 rounded-lg px-2.5 text-left text-[0.7813rem] transition-colors",
                    r.key === range.key ? "bg-rf-brand-soft font-medium text-rf-brand" : "text-rf-ink-2 hover:bg-rf-tile",
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="mt-2 border-t border-rf-line pt-2">
              <p className="px-1 text-[0.7188rem] text-rf-muted">Custom range</p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From" className="h-8 min-w-0 flex-1 rounded-lg border border-rf-line px-2 text-[0.75rem]" />
                <span className="text-rf-subtle">–</span>
                <input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} aria-label="To" className="h-8 min-w-0 flex-1 rounded-lg border border-rf-line px-2 text-[0.75rem]" />
              </div>
              <Button size="sm" className="mt-2 w-full" disabled={!from || !to} onClick={() => choose({ range: "custom", from, to })}>
                Apply
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The right-aligned filter row: granularity, date range and refresh, as in the reference. */
export function UsageFilters({
  granularity,
  onGranularity,
  refreshing,
  onRefresh,
  ...range
}: RangeProps & { granularity: Granularity; onGranularity: (g: Granularity) => void; refreshing: boolean; onRefresh: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <GranularitySelect value={granularity} onChange={onGranularity} />
      <RangePicker key={`${range.range.from}-${range.range.to}`} {...range} />
      <IconButton label="Refresh" onClick={onRefresh} className="size-9 border border-rf-line bg-rf-card">
        <motion.span animate={{ rotate: refreshing ? 360 : 0 }} transition={refreshing ? { repeat: Infinity, duration: 0.8, ease: "linear" } : ease.fast} className="flex">
          <RotateCw className="size-3.5" />
        </motion.span>
      </IconButton>
    </div>
  );
}
