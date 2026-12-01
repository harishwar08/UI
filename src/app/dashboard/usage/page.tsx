import { requireDashboardAccess } from "@/lib/auth/session";
import { BLOCK_SECONDS, rateLabel } from "@/lib/billing/plans";
import { istToday } from "@/lib/data/leads";
import { getUsage, usageRange, type Usage } from "@/lib/data/usage";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import type { BreakdownRow, UsageData } from "@/v2/usage/types";
import { UsageView } from "@/v2/usage/UsageView";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const param = (value: string | string[] | undefined) => (typeof value === "string" && value ? value : undefined);
const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/**
 * What the range's spend went on: billed calls (connected calls and phone test calls) from the call
 * rows, and number rent and adjustments from the credit ledger.
 */
function breakdown(usage: Usage): BreakdownRow[] {
  const rows: BreakdownRow[] = [];
  if (usage.total.spendPaise > 0) {
    rows.push({
      id: "calls",
      service: "Voice agent calls",
      unit: `${rateLabel(usage.rates.low, usage.rates.high)} per minute, ${BLOCK_SECONDS}-second blocks`,
      quantity: `${(usage.total.seconds / 60).toLocaleString("en-IN", { maximumFractionDigits: 1 })} min · ${count(usage.total.calls, "call", "calls")}`,
      spendPaise: usage.total.spendPaise,
    });
  }
  const debits = (kind: "number_rent" | "adjustment") => usage.ledger.filter((e) => e.kind === kind && e.amount_paise < 0);
  const rent = debits("number_rent");
  if (rent.length) {
    rows.push({
      id: "numbers",
      service: "Phone number rental",
      unit: "per number, per month",
      quantity: count(rent.length, "month", "months"),
      spendPaise: rent.reduce((s, e) => s - e.amount_paise, 0),
    });
  }
  const adjustments = debits("adjustment");
  if (adjustments.length) {
    rows.push({
      id: "adjustments",
      service: "Adjustments",
      unit: "made by RepeatFree",
      quantity: count(adjustments.length, "entry", "entries"),
      spendPaise: adjustments.reduce((s, e) => s - e.amount_paise, 0),
    });
  }
  return rows.sort((a, b) => b.spendPaise - a.spendPaise);
}

/** Usage: balance, spend in a date range (?range=, ?from=, ?to=) and what it went on. */
export default async function UsagePage({ searchParams }: PageProps) {
  const query = await searchParams;
  const range = usageRange({ range: param(query.range), from: param(query.from), to: param(query.to) });
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const usage = workspace.primaryBusiness ? await getUsage(workspace.primaryBusiness.id, range) : null;

  const data: UsageData = {
    range,
    today: istToday(),
    balancePaise: usage?.balancePaise ?? 0,
    minutesLeft: usage ? Math.floor(Math.max(0, usage.balancePaise) / usage.rates.high) : 0,
    days: usage ? [...usage.days].reverse() : [],
    breakdown: usage ? breakdown(usage) : [],
  };

  return <UsageView data={data} />;
}
