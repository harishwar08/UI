import { requireDashboardAccess } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { listStudioAgents } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";
import { AgentsView } from "@/v2/agents/list/AgentsView";
import type { RecentAgent } from "@/v2/home/Recents";

/** Agents: start a new one from a description, from scratch or from a template; open a recent one. */
export default async function AgentsPage() {
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const admin = createAdminClient();
  const owner = session.email || session.profile.full_name?.trim() || "You";

  const studio = admin && business ? await listStudioAgents(admin, business.id) : [];
  const edited = new Map(studio.map((a) => [a.id, a.updatedAt]));
  const agents: RecentAgent[] = workspace.aiEmployees.map((a) => ({
    id: a.id,
    name: a.name,
    owner,
    updatedAt: edited.get(a.id) ?? a.updated_at,
    status: a.status,
  }));

  return <AgentsView agents={agents} />;
}
