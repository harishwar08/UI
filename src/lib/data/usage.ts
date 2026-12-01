import type { SupabaseClient } from "@supabase/supabase-js";

import { bestPlan, getBalancePaise } from "@/lib/billing/credits";
import { settleMissedPayments } from "@/lib/billing/payments";
import type { Plan } from "@/lib/billing/plans";
import { businessRates } from "@/lib/billing/rates";
import type { CreditLedgerEntry, Database, Payment } from "@/lib/database.types";
import { istDay } from "@/lib/data/leads";
import { settleTestCalls } from "@/lib/studio/test-call-charges";
import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = SupabaseClient<Database>;

export type UsageDay = { day: string; calls: number; seconds: number; spendPaise: number };

export type UsageRangeKey = "today" | "yesterday" | "7d" | "30d" | "month" | "custom";

/** IST calendar days, both ends included, as YYYY-MM-DD. */
export type UsageRange = { key: UsageRangeKey; from: string; to: string };

export const USAGE_RANGES: Array<{ key: Exclude<UsageRangeKey, "custom">; label: string }> = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "month", label: "This month" },
];

export type Usage = {
  balancePaise: number;
  /** The cheapest and dearest rate among the live agents' voices (rates.ts businessRates). */
  rates: { low: number; high: number };
  plan: Plan | null;
  month: { calls: number; seconds: number; spendPaise: number };
  range: UsageRange;
  /** Billed calls in the range, added up. */
  total: { calls: number; seconds: number; spendPaise: number };
  days: UsageDay[];
  ledger: CreditLedgerEntry[];
  /** Every ledger entry in the range, when more than LEDGER_LIMIT are shown. */
  ledgerCount: number;
  payments: Payment[];
};

const DAY_MS = 86_400_000;
/** A custom range reaches back a year at most, so its calls stay inside one fetch. */
const MAX_RANGE_DAYS = 366;
export const LEDGER_LIMIT = 100;

// Day strings step as UTC midnights, so adding a day never trips over a clock change.
const dayString = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => dayString(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS);
/** The day as given, or undefined for anything that isn't a real date ("2026-02-30" too). */
const realDay = (value?: string) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value ? value : undefined;
const istStart = (day: string) => Date.parse(`${day}T00:00:00+05:30`);

/** The range the Usage page's ?range=, ?from= and ?to= ask for; the last 30 days when they ask for nothing usable. */
export function usageRange(query: { range?: string; from?: string; to?: string }): UsageRange {
  const today = istDay(Date.now());
  const last30 = addDays(today, -29);
  switch (query.range) {
    case "today":
      return { key: "today", from: today, to: today };
    case "yesterday":
      return { key: "yesterday", from: addDays(today, -1), to: addDays(today, -1) };
    case "7d":
      return { key: "7d", from: addDays(today, -6), to: today };
    case "month":
      return { key: "month", from: `${today.slice(0, 7)}-01`, to: today };
    case "custom": {
      // Opening Custom with no dates yet starts the pickers on the last 30 days.
      let from = realDay(query.from);
      let to = realDay(query.to);
      if (!from && !to) return { key: "custom", from: last30, to: today };
      to = to && to < today ? to : today;
      from = from ?? to;
      if (from > to) [from, to] = [to, from];
      if (from < addDays(to, 1 - MAX_RANGE_DAYS)) from = addDays(to, 1 - MAX_RANGE_DAYS);
      return { key: "custom", from, to };
    }
  }
  return { key: "30d", from: last30, to: today };
}

/** Connected calls and test calls charged between two instants, as one list. */
async function billedBetween(supabase: AdminClient, businessId: string, startMs: number, endMs: number) {
  const start = new Date(startMs).toISOString();
  const end = new Date(endMs).toISOString();
  const [{ data: calls }, { data: testCalls }] = await Promise.all([
    supabase
      .from("call_attempts")
      .select("created_at, billed_seconds, billed_minutes, charge_paise")
      .eq("business_id", businessId)
      .gte("created_at", start)
      .lt("created_at", end)
      .gt("charge_paise", 0)
      .limit(10000),
    supabase
      .from("studio_test_calls")
      .select("created_at, seconds, charge_paise")
      .eq("business_id", businessId)
      .eq("kind", "test_call")
      .gte("created_at", start)
      .lt("created_at", end)
      .gt("charge_paise", 0)
      .limit(10000),
  ]);
  return [
    // Calls billed before 30-second blocks kept whole minutes only.
    ...(calls ?? []).map((c) => ({ at: c.created_at, seconds: c.billed_seconds ?? (c.billed_minutes ?? 0) * 60, spend: c.charge_paise ?? 0 })),
    ...(testCalls ?? []).map((c) => ({ at: c.created_at, seconds: c.seconds ?? 0, spend: c.charge_paise ?? 0 })),
  ];
}

/** Everything the owner's Usage page shows, from billed calls, billed test calls, payments and the ledger. */
export async function getUsage(businessId: string, range: UsageRange): Promise<Usage | null> {
  const supabase = createAdminClient();
  if (!supabase) return null;

  // Test calls the owner left before they ended are charged now, and payments whose confirmation
  // never reached us are credited now, so the balance is current.
  await Promise.all([
    settleTestCalls(supabase, businessId),
    settleMissedPayments(supabase, { businessId, newerThanMs: 86_400_000, limit: 5 }),
  ]);

  const today = istDay(Date.now());
  const monthPrefix = today.slice(0, 7);
  const monthStart = istStart(`${monthPrefix}-01`);
  const todayEnd = istStart(today) + DAY_MS;
  const rangeStart = istStart(range.from);
  const rangeEnd = istStart(range.to) + DAY_MS;
  const start = new Date(rangeStart).toISOString();
  const end = new Date(rangeEnd).toISOString();
  // Every preset reaches into this month, so one fetch covers "This month" too; only an older custom range needs two.
  const joined = rangeEnd > monthStart;
  const [balancePaise, plan, rates, billed, olderBilled, { data: ledger, count: ledgerCount }, { data: payments }] = await Promise.all([
    getBalancePaise(supabase, businessId),
    bestPlan(supabase, businessId),
    businessRates(supabase, businessId),
    billedBetween(supabase, businessId, joined ? Math.min(rangeStart, monthStart) : monthStart, todayEnd),
    joined ? [] : billedBetween(supabase, businessId, rangeStart, rangeEnd),
    supabase
      .from("credit_ledger")
      .select("*", { count: "exact" })
      .eq("business_id", businessId)
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at", { ascending: false })
      .limit(LEDGER_LIMIT),
    supabase
      .from("payments")
      .select("*")
      .eq("business_id", businessId)
      .eq("status", "paid")
      .gte("paid_at", start)
      .lt("paid_at", end)
      .order("paid_at", { ascending: false })
      .limit(50),
  ]);

  const days = new Map<string, UsageDay>();
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) {
    days.set(day, { day, calls: 0, seconds: 0, spendPaise: 0 });
  }

  const month = { calls: 0, seconds: 0, spendPaise: 0 };
  const total = { calls: 0, seconds: 0, spendPaise: 0 };

  for (const call of [...billed, ...olderBilled]) {
    const day = istDay(call.at);
    const row = days.get(day);
    if (row) {
      for (const sum of [row, total]) {
        sum.calls++;
        sum.seconds += call.seconds;
        sum.spendPaise += call.spend;
      }
    }
    if (day.startsWith(monthPrefix)) {
      month.calls++;
      month.seconds += call.seconds;
      month.spendPaise += call.spend;
    }
  }

  return {
    balancePaise,
    rates,
    plan,
    month,
    range,
    total,
    days: [...days.values()].reverse(),
    ledger: (ledger as CreditLedgerEntry[] | null) ?? [],
    ledgerCount: ledgerCount ?? 0,
    payments: (payments as Payment[] | null) ?? [],
  };
}
