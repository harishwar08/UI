import type { UsageRangeKey } from "@/lib/data/usage";

export type UsageDayPoint = { day: string; calls: number; seconds: number; spendPaise: number };

export type BreakdownRow = { id: string; service: string; unit: string; quantity: string; spendPaise: number };

/** Everything the Usage page shows, already shaped on the server from lib/data/usage. */
export type UsageData = {
  range: { key: UsageRangeKey; from: string; to: string };
  today: string;
  balancePaise: number;
  /** At the dearest live voice, so it's never more than the owner gets. */
  minutesLeft: number;
  /** Oldest first; used for the CSV. */
  days: UsageDayPoint[];
  breakdown: BreakdownRow[];
};
