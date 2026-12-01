/**
 * Home stats, worked out from the business's calls: today, this week against a goal, how many
 * connected and showed interest, visits booked, a per-day pace for the month, and rates per
 * agent and per campaign. Pure functions so the numbers are easy to test.
 */

export type HomeCall = {
  id: string;
  agentId: string | null;
  campaign: string | null;
  connected: boolean;
  interested: boolean;
  visitBooked: boolean;
  createdAt: string;
};

export type Tally = { calls: number; connected: number; interested: number; visits: number };

export type DayPace = Tally & { day: number; date: Date; isToday: boolean; isFuture: boolean };

export type RateRow = { key: string; label: string; calls: number; connected: number; interested: number };

export const DEFAULT_WEEKLY_GOAL = 100;
export const NO_CAMPAIGN = "No campaign";

const EMPTY: Tally = { calls: 0, connected: 0, interested: 0, visits: 0 };

function addCall(t: Tally, c: HomeCall): Tally {
  return {
    calls: t.calls + 1,
    connected: t.connected + (c.connected ? 1 : 0),
    interested: t.interested + (c.interested ? 1 : 0),
    visits: t.visits + (c.visitBooked ? 1 : 0),
  };
}

export function tallyOf(calls: HomeCall[]): Tally {
  return calls.reduce(addCall, EMPTY);
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Weeks start on Monday. */
export function startOfWeek(d: Date): Date {
  const day = startOfDay(d);
  const back = (day.getDay() + 6) % 7;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - back);
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function within(calls: HomeCall[], from: Date, to: Date): HomeCall[] {
  const a = from.getTime();
  const b = to.getTime();
  return calls.filter((c) => {
    const t = Date.parse(c.createdAt);
    return t >= a && t < b;
  });
}

export function callsToday(calls: HomeCall[], now: Date): HomeCall[] {
  const from = startOfDay(now);
  return within(calls, from, new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1));
}

export function callsThisWeek(calls: HomeCall[], now: Date): HomeCall[] {
  const from = startOfWeek(now);
  return within(calls, from, new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7));
}

export function callsThisMonth(calls: HomeCall[], now: Date): HomeCall[] {
  const from = startOfMonth(now);
  return within(calls, from, new Date(from.getFullYear(), from.getMonth() + 1, 1));
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function callsYesterday(calls: HomeCall[], now: Date): HomeCall[] {
  const today = startOfDay(now);
  return within(calls, new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1), today);
}

/** Last week from Monday up to this same moment a week ago, so the two weeks compare fairly. */
export function callsLastWeekSoFar(calls: HomeCall[], now: Date): HomeCall[] {
  const monday = startOfWeek(now);
  return within(calls, new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7), new Date(now.getTime() - 7 * DAY_MS));
}

/** Days still to come this week, today included (Monday gives 7, Sunday gives 1). */
export function daysLeftInWeek(now: Date): number {
  return 7 - ((now.getDay() + 6) % 7);
}

/** One entry per day of `now`'s month, with that day's tally. */
export function monthPace(calls: HomeCall[], now: Date): DayPace[] {
  const first = startOfMonth(now);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const today = startOfDay(now).getTime();
  const byDay = new Map<number, Tally>();
  for (const c of callsThisMonth(calls, now)) {
    const day = new Date(Date.parse(c.createdAt)).getDate();
    byDay.set(day, addCall(byDay.get(day) ?? EMPTY, c));
  }
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(first.getFullYear(), first.getMonth(), i + 1);
    return { day: i + 1, date, isToday: date.getTime() === today, isFuture: date.getTime() > today, ...(byDay.get(i + 1) ?? EMPTY) };
  });
}

/** Share as a whole percent; 0 when there is nothing to divide by. */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/**
 * Rates grouped by a key. `known` rows (every agent, every campaign) show even with no calls,
 * so the owner sees which ones have not called yet. Rows with calls come first, busiest first.
 */
export function rateRows(calls: HomeCall[], keyOf: (c: HomeCall) => string, known: Array<{ key: string; label: string }>): RateRow[] {
  const rows = new Map<string, RateRow>(known.map((k) => [k.key, { ...k, calls: 0, connected: 0, interested: 0 }]));
  for (const c of calls) {
    const key = keyOf(c);
    const row = rows.get(key) ?? { key, label: key, calls: 0, connected: 0, interested: 0 };
    rows.set(key, {
      ...row,
      calls: row.calls + 1,
      connected: row.connected + (c.connected ? 1 : 0),
      interested: row.interested + (c.interested ? 1 : 0),
    });
  }
  return [...rows.values()].sort((a, b) => b.calls - a.calls || a.label.localeCompare(b.label));
}

/** Reads a saved weekly goal, falling back to the default for anything that is not a positive whole number. */
export function parseGoal(raw: string | null | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 100000 ? n : DEFAULT_WEEKLY_GOAL;
}
