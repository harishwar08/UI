import { requireDashboardAccess } from "@/lib/auth/session";
import { AnalyticsView } from "@/v2/analytics/AnalyticsView";
import { loadAnalytics } from "@/v2/analytics/load";

/** Call logs: Agent analytics opened on its Call Logs tab. */
export default async function CallLogsPage() {
  const session = await requireDashboardAccess();
  const data = await loadAnalytics(session.userId);
  return <AnalyticsView data={data} initialTab="logs" />;
}
