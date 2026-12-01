import { requireDashboardAccess } from "@/lib/auth/session";
import { loadAnalytics } from "@/v2/analytics/load";
import { HomeView } from "@/v2/home/HomeView";
import type { HomeCall } from "@/v2/home/stats/stats";

/** Home: the owner's call stats dashboard. */
export default async function DashboardPage() {
  const session = await requireDashboardAccess();
  const analytics = await loadAnalytics(session.userId);
  const ownerName = session.profile.full_name?.trim().split(/\s+/)[0] || "there";

  // Only what the stats need goes to the browser: no transcripts or phone numbers.
  const calls: HomeCall[] = analytics.calls.map((c) => ({
    id: c.id,
    agentId: c.agentId,
    campaign: c.campaign,
    connected: c.status === "connected",
    interested: c.outcome === "interested",
    visitBooked: c.visitRequested,
    createdAt: c.createdAt,
  }));

  return <HomeView stats={{ ownerName, calls, agents: analytics.agents, campaigns: analytics.campaigns }} />;
}
