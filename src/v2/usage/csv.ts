import type { UsageDayPoint } from "./types";
import type { Granularity } from "./UsageFilters";

type Bucket = { label: string; calls: number; seconds: number; spendPaise: number };

/** The Monday of a day's week, as YYYY-MM-DD. */
function weekOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const back = (date.getUTCDay() + 6) % 7;
  return new Date(date.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

/** Days, or weeks when asked (or, on Auto, when the range is longer than two months). */
function buckets(days: UsageDayPoint[], granularity: Granularity): Bucket[] {
  const weekly = granularity === "week" || (granularity === "auto" && days.length > 62);
  const map = new Map<string, Bucket>();
  for (const d of days) {
    const label = weekly ? `Week of ${weekOf(d.day)}` : d.day;
    const prev = map.get(label) ?? { label, calls: 0, seconds: 0, spendPaise: 0 };
    map.set(label, { label, calls: prev.calls + d.calls, seconds: prev.seconds + d.seconds, spendPaise: prev.spendPaise + d.spendPaise });
  }
  return [...map.values()];
}

/** Saves the period's billed calls as a CSV the browser downloads. */
export function downloadCsv(days: UsageDayPoint[], granularity: Granularity, filename: string): void {
  const rows = [
    ["Period", "Billed calls", "Minutes", "Spend (INR)"],
    ...buckets(days, granularity).map((b) => [b.label, String(b.calls), (b.seconds / 60).toFixed(1), (b.spendPaise / 100).toFixed(2)]),
  ];
  const csv = rows.map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
