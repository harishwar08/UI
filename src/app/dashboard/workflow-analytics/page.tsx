import { requireDashboardAccess } from "@/lib/auth/session";
import { WorkflowAnalyticsView } from "@/v2/workflow-analytics/WorkflowAnalyticsView";

/** Workflow analytics: an enterprise-plan feature. */
export default async function WorkflowAnalyticsPage() {
  await requireDashboardAccess();
  return <WorkflowAnalyticsView />;
}
