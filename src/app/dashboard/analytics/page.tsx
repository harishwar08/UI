import { requireDashboardAccess } from "@/lib/auth/session";
import { AnalyticsView, type AnalyticsTab } from "@/v2/analytics/AnalyticsView";
import { loadAnalytics } from "@/v2/analytics/load";

const TABS: AnalyticsTab[] = ["overview", "connectivity", "engagement", "tools", "goals", "experiments", "groupby", "logs"];

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Agent analytics: KPIs, charts and breakdowns of the business's calls. */
export default async function AnalyticsPage({ searchParams }: PageProps) {
  const session = await requireDashboardAccess();
  const query = await searchParams;
  const asked = typeof query.tab === "string" ? query.tab : "overview";
  const tab = TABS.find((t) => t === asked) ?? "overview";
  const data = await loadAnalytics(session.userId);
  return <AnalyticsView data={data} initialTab={tab} />;
}
