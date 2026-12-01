"use client";

import { ArrowRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { Card } from "../../analytics/kit";
import { ease } from "../../motion";
import { cn } from "../../ui/cn";
import type { DayPace } from "./stats";

const CONNECTED = "var(--color-rf-brand)";
const NOT_CONNECTED = "#bfcdf5";
const VISIT = "#d6246e";
const TICK_COUNT = 4;

const MONTH_LONG = new Intl.DateTimeFormat("en-IN", { month: "long" });
const MONTH = new Intl.DateTimeFormat("en-IN", { month: "short" });
const DAY_LABEL = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" });

/** Round axis steps: 0 to 4 at least, otherwise a whole step that fits the busiest day in four. */
function axisTicks(max: number): number[] {
  const step = Math.max(1, Math.ceil(max / TICK_COUNT));
  return Array.from({ length: TICK_COUNT + 1 }, (_, i) => i * step);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function Legend() {
  const items = [
    { label: "Connected", swatch: <span className="size-2.5 rounded-[0.1875rem]" style={{ background: CONNECTED }} /> },
    { label: "Not connected", swatch: <span className="size-2.5 rounded-[0.1875rem]" style={{ background: NOT_CONNECTED }} /> },
    { label: "Visit booked", swatch: <span className="size-2 rounded-full" style={{ background: VISIT }} /> },
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[0.75rem] text-rf-ink-2">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          {it.swatch} {it.label}
        </span>
      ))}
    </div>
  );
}

function Tip({ day, alignRight }: { day: DayPace; alignRight: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={ease.fast}
      className={cn("pointer-events-none absolute bottom-full z-20 mb-2 w-max rounded-xl bg-rf-ink px-3 py-2 text-left text-[0.7188rem] text-white shadow-rf-pop", alignRight ? "right-0" : "left-0")}
    >
      <p className="mb-1 text-white/60">{DAY_LABEL.format(day.date)}</p>
      <p>{plural(day.calls, "call")}</p>
      <p className="flex items-center gap-1.5">
        <span className="size-2 rounded-[0.125rem]" style={{ background: CONNECTED }} /> {day.connected} connected
      </p>
      <p className="flex items-center gap-1.5">
        <span className="size-2 rounded-[0.125rem]" style={{ background: NOT_CONNECTED }} /> {day.calls - day.connected} not connected
      </p>
      {day.visits > 0 && (
        <p className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: VISIT }} /> {plural(day.visits, "visit")} booked
        </p>
      )}
    </motion.div>
  );
}

/** What the picked day looked like, with a way into the call logs. */
function DayDetail({ day }: { day: DayPace }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4, transition: ease.fast }}
      transition={ease.soft}
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rf-tile px-4 py-2.5 text-[0.8125rem]"
    >
      <p className="text-rf-ink-2">
        <span className="font-medium text-rf-ink">{DAY_LABEL.format(day.date)}</span>
        <span className="mx-2 text-rf-subtle">·</span>
        {day.calls === 0
          ? "No calls this day"
          : `${plural(day.calls, "call")}, ${day.connected} connected, ${day.interested} interested, ${plural(day.visits, "visit")} booked`}
      </p>
      {day.calls > 0 && (
        <Link href="/dashboard/analytics?tab=logs" className="inline-flex items-center gap-1.5 font-medium text-rf-brand hover:text-rf-brand-hover">
          View call logs <ArrowRight className="size-3.5" />
        </Link>
      )}
    </motion.div>
  );
}

function Bar({ day, top, index }: { day: DayPace; top: number; index: number }) {
  const notConnected = day.calls - day.connected;
  return (
    <motion.span
      className="flex w-[52%] max-w-[1.25rem] origin-bottom flex-col-reverse gap-[2px]"
      style={{ height: `${(day.calls / top) * 100}%` }}
      initial={{ scaleY: 0 }}
      animate={{ scaleY: 1 }}
      transition={{ duration: 0.6, delay: index * 0.012, ease: [0.16, 1, 0.3, 1] }}
    >
      {day.connected > 0 && <span className={cn("min-h-[2px]", notConnected === 0 && "rounded-t-[4px]")} style={{ flex: day.connected, background: CONNECTED }} />}
      {notConnected > 0 && <span className="min-h-[2px] rounded-t-[4px]" style={{ flex: notConnected, background: NOT_CONNECTED }} />}
    </motion.span>
  );
}

/** "Calling pace": a bar per day of the month, connected under not connected, a dot for visits booked. */
export function PaceChart({ days }: { days: DayPace[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const ticks = axisTicks(Math.max(...days.map((d) => d.calls), 0));
  const top = ticks[ticks.length - 1]!;
  const sofar = days.filter((d) => !d.isFuture);
  const total = sofar.reduce((s, d) => s + d.calls, 0);
  const average = sofar.length ? total / sofar.length : 0;
  const pickedDay = picked === null ? null : (days.find((d) => d.day === picked) ?? null);

  return (
    <Card className="flex h-full flex-col p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[0.9375rem] font-medium">Calling pace</h2>
          <p className="mt-0.5 text-[0.8125rem] text-rf-muted">
            {MONTH_LONG.format(days[0]!.date)} · {total === 0 ? "no calls yet" : `${average.toFixed(1)} calls a day on average`} · click a bar for details
          </p>
        </div>
        <Legend />
      </div>

      <div className="mt-6 flex min-h-[15rem] flex-1 gap-3">
        <div className="relative w-5 shrink-0 text-right text-[0.6875rem] tabular-nums text-rf-subtle">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1" onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <span key={t} aria-hidden className={cn("absolute inset-x-0 h-px", t === 0 ? "bg-rf-line-strong" : "bg-rf-line/70")} style={{ bottom: `${(t / top) * 100}%` }} />
          ))}
          {total === 0 && <p className="absolute inset-0 flex items-center justify-center text-[0.8125rem] text-rf-muted">No calls yet this month</p>}
          <div className="relative flex h-full items-end">
            {days.map((d, i) => {
              const isPicked = picked === d.day;
              return (
                <button
                  key={d.day}
                  type="button"
                  disabled={d.isFuture}
                  aria-pressed={isPicked}
                  aria-label={`${DAY_LABEL.format(d.date)}: ${plural(d.calls, "call")}, ${d.connected} connected, ${plural(d.visits, "visit")} booked`}
                  onClick={() => setPicked(isPicked ? null : d.day)}
                  onPointerEnter={() => setHover(i)}
                  className={cn(
                    "relative flex h-full flex-1 flex-col items-center justify-end rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-rf-brand/40",
                    isPicked ? "bg-rf-brand-soft/70" : !d.isFuture && "hover:bg-rf-tile",
                  )}
                >
                  {d.visits > 0 && <span aria-hidden className="mb-1.5 size-2 rounded-full ring-2 ring-rf-card" style={{ background: VISIT }} />}
                  {d.calls > 0 && <Bar day={d} top={top} index={i} />}
                  <AnimatePresence>{hover === i && d.calls > 0 && <Tip day={d} alignRight={i > days.length * 0.6} />}</AnimatePresence>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Day numbers sit under the plot (past the axis column); every other one hides when the card is narrow. */}
      <div className="@container ml-8 mt-2 flex text-[0.6875rem] tabular-nums">
        {days.map((d, i) => (
          <span key={d.day} className={cn("flex flex-1 flex-col items-center", i % 2 === 1 && !d.isToday && "@max-2xl:invisible")}>
            <span className={cn(d.isToday ? "font-semibold text-rf-brand" : d.isFuture ? "text-rf-subtle/70" : "text-rf-muted")}>{d.day}</span>
            {d.day === 1 && <span className="mt-0.5 font-medium text-rf-ink-2">{MONTH.format(d.date)}</span>}
          </span>
        ))}
      </div>

      <AnimatePresence initial={false}>{pickedDay && <DayDetail key={pickedDay.day} day={pickedDay} />}</AnimatePresence>
    </Card>
  );
}
