"use client";

import { CalendarCheck, CalendarRange, Pencil, PhoneCall, PhoneIncoming, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { Card } from "../../analytics/kit";
import { cn } from "../../ui/cn";
import { percent, type Tally } from "./stats";

const MAX_GOAL = 100000;

function Tile({ icon: Icon, tint, label, aside, children }: { icon: LucideIcon; tint: string; label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Card className="flex flex-col p-5 transition-shadow hover:shadow-[0_6px_20px_-12px_rgb(17_17_17/0.18)]">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2.5 text-[0.8125rem] font-medium text-rf-ink-2">
          <span className={cn("flex size-7 items-center justify-center rounded-lg", tint)}>
            <Icon className="size-3.5" strokeWidth={2} />
          </span>
          {label}
        </p>
        {aside}
      </div>
      {children}
    </Card>
  );
}

function Big({ value, tone, after }: { value: number; tone?: "pink"; after?: ReactNode }) {
  return (
    <p className="mt-4 flex items-baseline gap-2">
      <span className={cn("text-[2.25rem] font-normal leading-none tabular-nums tracking-[-0.03em]", tone === "pink" ? "text-[#d6246e]" : "text-rf-ink")}>{value}</span>
      {after}
    </p>
  );
}

function Sub({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-[0.8125rem] text-rf-muted">{children}</p>;
}

/** The bottom line of a card, pinned down so the cards in a row line up. */
function Foot({ children }: { children: ReactNode }) {
  return <div className="mt-auto flex items-center gap-2 pt-4">{children}</div>;
}

/** "+3 vs last week": green going up, grey when level, red going down, always with an arrow and words. */
function Delta({ now, before, against }: { now: number; before: number; against: string }) {
  const diff = now - before;
  const Icon = diff >= 0 ? TrendingUp : TrendingDown;
  const tone = diff > 0 ? "bg-rf-good-soft text-rf-good" : diff < 0 ? "bg-rf-bad-soft text-rf-bad" : "bg-rf-tile text-rf-muted";
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.7188rem] font-medium", tone)}>
      <Icon className="size-3" />
      {diff > 0 ? `+${diff}` : diff} vs {against}
    </span>
  );
}

/** The weekly goal as a small pill; click it to type a new one (Enter or leaving the box saves, Esc cancels). */
function GoalEditor({ goal, onChange }: { goal: number; onChange: (goal: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(String(goal));

  const commit = () => {
    const n = Number(text);
    if (Number.isInteger(n) && n > 0 && n <= MAX_GOAL) onChange(n);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        autoFocus
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_GOAL}
        aria-label="Weekly call goal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setEditing(false);
        }}
        className="h-7 w-20 rounded-full border border-rf-brand bg-rf-card px-3 text-[0.75rem] tabular-nums text-rf-ink outline-none"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        setText(String(goal));
        setEditing(true);
      }}
      className="group inline-flex h-7 items-center gap-1.5 rounded-full bg-rf-tile px-2.5 text-[0.75rem] text-rf-muted transition-colors hover:bg-rf-tile-hover hover:text-rf-ink"
    >
      Goal {goal}
      <Pencil className="size-3 opacity-60 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

type Props = {
  today: Tally;
  yesterday: Tally;
  week: Tally;
  lastWeekSoFar: Tally;
  month: Tally;
  daysLeft: number;
  goal: number;
  onGoalChange: (goal: number) => void;
};

/** Four cards across the top: today, this week against the goal, pickups and interest, visits booked. */
export function StatTiles({ today, yesterday, week, lastWeekSoFar, month, daysLeft, goal, onGoalChange }: Props) {
  const toGo = Math.max(goal - week.calls, 0);
  const progress = Math.min(week.calls / goal, 1);
  const perDay = Math.ceil(toGo / daysLeft);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      <Tile icon={PhoneCall} tint="bg-rf-brand-soft text-rf-brand" label="Calls today">
        <Big value={today.calls} />
        <Sub>{today.calls === 0 ? "No calls yet today" : `${today.connected} connected · ${today.interested} interested`}</Sub>
        <Foot>
          <Delta now={today.calls} before={yesterday.calls} against="yesterday" />
        </Foot>
      </Tile>

      <Tile icon={CalendarRange} tint="bg-rf-brand-soft text-rf-brand" label="This week" aside={<GoalEditor goal={goal} onChange={onGoalChange} />}>
        <Big value={week.calls} after={<span className="text-[1rem] tabular-nums text-rf-subtle">/ {goal}</span>} />
        <div className="mt-3.5 h-1.5 overflow-hidden rounded-full bg-rf-brand-soft" role="progressbar" aria-label="Weekly goal progress" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={week.calls}>
          <motion.span
            className="block h-full origin-left rounded-full bg-rf-brand"
            style={{ width: `${progress * 100}%` }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>
        <Sub>{toGo === 0 ? "Goal reached" : `${toGo} to go · about ${perDay} a day`}</Sub>
        <Foot>
          <Delta now={week.calls} before={lastWeekSoFar.calls} against="last week" />
        </Foot>
      </Tile>

      <Tile icon={PhoneIncoming} tint="bg-rf-good-soft text-rf-good" label="Pickups this month">
        <div className="mt-4 grid grid-cols-2">
          <div className="pr-4">
            <p className="text-[2.25rem] leading-none tabular-nums tracking-[-0.03em]">{month.connected}</p>
            <p className="mt-2 text-[0.75rem] text-rf-muted">Connected</p>
            <p className="whitespace-nowrap text-[0.8125rem] font-medium text-rf-ink-2">{percent(month.connected, month.calls)}% of calls</p>
          </div>
          <div className="border-l border-rf-line pl-4">
            <p className="text-[2.25rem] leading-none tabular-nums tracking-[-0.03em]">{month.interested}</p>
            <p className="mt-2 text-[0.75rem] text-rf-muted">Interested</p>
            <p className="whitespace-nowrap text-[0.8125rem] font-medium text-rf-ink-2">{percent(month.interested, month.connected)}% of pickups</p>
          </div>
        </div>
      </Tile>

      <Tile icon={CalendarCheck} tint="bg-[#fcebf3] text-[#d6246e]" label="Visits booked this month">
        <Big value={month.visits} tone="pink" />
        <Sub>{month.visits === 0 ? "None booked yet" : `From ${month.interested} interested ${month.interested === 1 ? "caller" : "callers"}`}</Sub>
        <Foot>
          <span className="text-[0.75rem] text-rf-muted">{percent(month.visits, month.calls)}% of all calls this month</span>
        </Foot>
      </Tile>
    </div>
  );
}
