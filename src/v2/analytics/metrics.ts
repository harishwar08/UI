import { SHORT_CALL_SECONDS, type CallRow } from "./types";

export type DateRange = { from: Date; to: Date };
export type Granularity = "day" | "week" | "month" | "quarter";
export type MetricKey = "attempted" | "connected" | "latency" | "duration" | "minutes" | "short";
export type Point = { key: string; label: string; value: number; count: number };

const DAY_MS = 86_400_000;

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

export function lastDays(days: number, now: Date = new Date()): DateRange {
  return { from: startOfDay(addDays(now, -(days - 1))), to: endOfDay(now) };
}

export function inRange(calls: CallRow[], range: DateRange): CallRow[] {
  const from = range.from.getTime();
  const to = range.to.getTime();
  return calls.filter((c) => {
    const at = Date.parse(c.createdAt);
    return at >= from && at <= to;
  });
}

const RANGE_FMT = new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric" });

export function rangeLabel(range: DateRange): string {
  return `${RANGE_FMT.format(range.from)} - ${RANGE_FMT.format(range.to)}`;
}

export type Kpis = {
  attempted: number;
  connected: number;
  pickupRate: number;
  latencyMs: number;
  avgDuration: number;
  totalMinutes: number;
  short: number;
  shortRate: number;
};

function avg(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

export function kpis(calls: CallRow[]): Kpis {
  const connected = calls.filter((c) => c.status === "connected");
  const short = connected.filter((c) => c.duration < SHORT_CALL_SECONDS).length;
  const totalSeconds = connected.reduce((sum, c) => sum + c.duration, 0);
  return {
    attempted: calls.length,
    connected: connected.length,
    pickupRate: calls.length ? connected.length / calls.length : 0,
    latencyMs: Math.round(avg(calls.flatMap((c) => (c.latencyMs === null ? [] : [c.latencyMs])))),
    avgDuration: avg(connected.map((c) => c.duration)),
    totalMinutes: Math.round(totalSeconds / 60),
    short,
    shortRate: connected.length ? short / connected.length : 0,
  };
}

/** One metric's value over a slice of calls, as the selected KPI tile shows it. */
export function metricValue(calls: CallRow[], metric: MetricKey, percent: boolean): number {
  const k = kpis(calls);
  switch (metric) {
    case "attempted":
      return k.attempted;
    case "connected":
      return percent ? k.pickupRate * 100 : k.connected;
    case "latency":
      return k.latencyMs;
    case "duration":
      return k.avgDuration;
    case "minutes":
      return k.totalMinutes;
    case "short":
      return percent ? k.shortRate * 100 : k.short;
  }
}

function bucketStart(d: Date, gran: Granularity): Date {
  if (gran === "day") return startOfDay(d);
  if (gran === "week") return startOfDay(addDays(d, -d.getDay()));
  if (gran === "month") return new Date(d.getFullYear(), d.getMonth(), 1);
  return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
}

function nextBucket(d: Date, gran: Granularity): Date {
  if (gran === "day") return addDays(d, 1);
  if (gran === "week") return addDays(d, 7);
  if (gran === "month") return new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return new Date(d.getFullYear(), d.getMonth() + 3, 1);
}

const SHORT_FMT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const MONTH_FMT = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });

function bucketLabel(d: Date, gran: Granularity): string {
  if (gran === "day" || gran === "week") return SHORT_FMT.format(d);
  if (gran === "month") return MONTH_FMT.format(d);
  return `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
}

/** The range cut into day/week/month/quarter buckets, each with the metric over its calls. */
export function series(calls: CallRow[], range: DateRange, gran: Granularity, metric: MetricKey, percent: boolean): Point[] {
  const points: Point[] = [];
  let cursor = bucketStart(range.from, gran);
  let guard = 0;
  while (cursor.getTime() <= range.to.getTime() && guard < 400) {
    const next = nextBucket(cursor, gran);
    const slice = inRange(calls, { from: cursor, to: new Date(next.getTime() - 1) });
    points.push({ key: cursor.toISOString(), label: bucketLabel(cursor, gran), value: metricValue(slice, metric, percent), count: slice.length });
    cursor = next;
    guard += 1;
  }
  return points;
}

export function daysBetween(range: DateRange): number {
  return Math.round((startOfDay(range.to).getTime() - startOfDay(range.from).getTime()) / DAY_MS) + 1;
}

/** Counts of a key over calls, biggest first. */
export function tally<T extends string>(calls: CallRow[], keyOf: (c: CallRow) => T | null): Array<{ key: T; count: number }> {
  const counts = new Map<T, number>();
  for (const c of calls) {
    const k = keyOf(c);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}
