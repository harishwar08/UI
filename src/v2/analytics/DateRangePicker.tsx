"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { useState } from "react";

import { cn } from "../ui/cn";
import { PopPanel, useDismiss } from "./kit";
import { endOfDay, lastDays, rangeLabel, startOfDay, type DateRange } from "./metrics";

const PRESETS: Array<{ label: string; days: number }> = [
  { label: "Today", days: 1 },
  { label: "Last 7 days", days: 7 },
  { label: "Last 14 days", days: 14 },
  { label: "Last 30 days", days: 30 },
  { label: "Last 60 days", days: 60 },
  { label: "Last 90 days", days: 90 },
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTH_FMT = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function Month({ first, range, pending, onPick, today }: { first: Date; range: DateRange; pending: Date | null; onPick: (d: Date) => void; today: Date }) {
  const lead = first.getDay();
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells: Array<Date | null> = [...Array.from({ length: lead }, () => null), ...Array.from({ length: count }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1))];
  const from = pending ?? range.from;
  const to = pending ? null : range.to;

  return (
    <div className="grid grid-cols-7 gap-y-1.5 text-center text-[0.8125rem]">
      {WEEKDAYS.map((w) => (
        <span key={w} className="pb-2 text-[0.75rem] text-rf-muted">{w}</span>
      ))}
      {cells.map((d, i) => {
        if (!d) return <span key={`e${i}`} />;
        const isStart = sameDay(d, from);
        const isEnd = to !== null && sameDay(d, to);
        const between = to !== null && d > from && d < startOfDay(to);
        const future = d > today;
        return (
          <span key={d.toISOString()} className={cn("flex justify-center", (between || (isStart && to && !isEnd) || (isEnd && !isStart)) && "bg-rf-pill", isStart && to && !isEnd && "rounded-l-lg", isEnd && !isStart && "rounded-r-lg")}>
            <button
              type="button"
              disabled={future}
              onClick={() => onPick(d)}
              className={cn(
                "size-8 rounded-lg tabular-nums transition-colors duration-150 disabled:text-rf-subtle",
                isStart || isEnd ? "bg-rf-ink font-medium text-white" : "text-rf-ink hover:bg-rf-pill-hover",
              )}
            >
              {d.getDate()}
            </button>
          </span>
        );
      })}
    </div>
  );
}

/**
 * The reference's date control: a pill showing the range; its panel has quick ranges on the left,
 * two months side by side (click a start day, then an end day) and an optional time window.
 */
export function DateRangePicker({ value, onChange }: { value: DateRange; onChange: (r: DateRange) => void }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Date | null>(null);
  const [view, setView] = useState(() => new Date(value.to.getFullYear(), value.to.getMonth(), 1));
  const [timeOn, setTimeOn] = useState(false);
  const [times, setTimes] = useState({ from: "00:00", to: "23:59" });
  const ref = useDismiss(open, () => {
    setOpen(false);
    setPending(null);
  });
  const today = endOfDay(new Date());
  const next = new Date(view.getFullYear(), view.getMonth() + 1, 1);
  const days = Math.round((startOfDay(value.to).getTime() - value.from.getTime()) / 86_400_000) + 1;
  const presetActive = sameDay(value.to, today) ? PRESETS.find((p) => p.days === days)?.label : undefined;

  const withTimes = (r: DateRange, t = times, on = timeOn): DateRange => {
    if (!on) return { from: startOfDay(r.from), to: endOfDay(r.to) };
    const [fh, fm] = t.from.split(":").map(Number);
    const [th, tm] = t.to.split(":").map(Number);
    const from = new Date(r.from.getFullYear(), r.from.getMonth(), r.from.getDate(), fh ?? 0, fm ?? 0);
    const to = new Date(r.to.getFullYear(), r.to.getMonth(), r.to.getDate(), th ?? 23, tm ?? 59, 59, 999);
    return { from, to };
  };

  const pick = (d: Date) => {
    if (!pending) {
      setPending(d);
      return;
    }
    const [a, b] = d < pending ? [d, pending] : [pending, d];
    setPending(null);
    onChange(withTimes({ from: a, to: b }));
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 items-center gap-2 rounded-full border border-rf-line bg-rf-card px-3.5 text-[0.8125rem] text-rf-ink transition-colors hover:border-rf-line-strong"
      >
        <CalendarDays className="size-4 text-rf-ink-2" />
        {rangeLabel(value)}
      </button>
      <PopPanel open={open} className="flex w-[min(41.25rem,calc(100vw-3rem))] gap-4 p-3">
        <ul className="w-[7.25rem] shrink-0 space-y-0.5 pt-1">
          {PRESETS.map((p) => (
            <li key={p.label}>
              <button
                type="button"
                onClick={() => {
                  const r = lastDays(p.days);
                  setView(new Date(r.to.getFullYear(), r.to.getMonth(), 1));
                  setPending(null);
                  onChange(withTimes(r));
                }}
                className={cn("h-8 w-full rounded-lg px-2.5 text-left text-[0.8125rem] transition-colors", presetActive === p.label ? "bg-rf-pill text-rf-ink" : "text-rf-ink-2 hover:bg-rf-tile-hover")}
              >
                {p.label}
              </button>
            </li>
          ))}
        </ul>
        <div className="min-w-0 flex-1">
          <div className="grid grid-cols-2 gap-6">
            {[view, next].map((m, i) => (
              <div key={m.toISOString()}>
                <div className="mb-3 flex h-8 items-center justify-between">
                  {i === 0 ? (
                    <button type="button" aria-label="Previous month" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))} className="flex size-7 items-center justify-center rounded-full hover:bg-rf-pill">
                      <ChevronLeft className="size-4" />
                    </button>
                  ) : (
                    <span className="size-7" />
                  )}
                  <span className="text-[0.8438rem] font-medium">{MONTH_FMT.format(m)}</span>
                  {i === 1 ? (
                    <button type="button" aria-label="Next month" onClick={() => setView(next)} className="flex size-7 items-center justify-center rounded-full hover:bg-rf-pill">
                      <ChevronRight className="size-4" />
                    </button>
                  ) : (
                    <span className="size-7" />
                  )}
                </div>
                <Month first={m} range={value} pending={pending} onPick={pick} today={today} />
              </div>
            ))}
          </div>
          <div className="mt-3 border-t border-rf-line pt-3">
            {timeOn ? (
              <div className="flex items-center gap-2 text-[0.7813rem] text-rf-ink-2">
                <span>From</span>
                {(["from", "to"] as const).map((k, i) => (
                  <span key={k} className="contents">
                    {i === 1 && <span>to</span>}
                    <input
                      type="time"
                      value={times[k]}
                      aria-label={k === "from" ? "Start time" : "End time"}
                      onChange={(e) => {
                        const t = { ...times, [k]: e.target.value };
                        setTimes(t);
                        onChange(withTimes(value, t, true));
                      }}
                      className="h-8 rounded-lg border border-rf-line bg-rf-card px-2 text-[0.7813rem] outline-none focus:border-rf-line-strong"
                    />
                  </span>
                ))}
                <button
                  type="button"
                  aria-label="Remove time filter"
                  onClick={() => {
                    setTimeOn(false);
                    onChange(withTimes(value, times, false));
                  }}
                  className="ml-auto flex size-7 items-center justify-center rounded-full text-rf-muted hover:bg-rf-pill"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setTimeOn(true)} className="flex h-8 items-center gap-2 rounded-lg px-2 text-[0.8125rem] text-rf-ink hover:bg-rf-tile-hover">
                <Plus className="size-4" /> Add time filter
              </button>
            )}
          </div>
        </div>
      </PopPanel>
    </div>
  );
}

