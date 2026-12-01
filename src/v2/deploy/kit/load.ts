import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { listNumbers } from "@/lib/numbers/numbers";
import { createAdminClient } from "@/lib/supabase/admin";

import type { AgentChoice, DeployData, VersionChoice } from "./types";

type ConfigRow = { ai_employee_id: string; published_revision: number | null; draft_revision: number | null; has_unpublished_changes: boolean | null; published_at: string | null };

/** An agent's versions: the published one, and its unpublished draft when there is one. */
function versionsOf(config: ConfigRow | undefined): VersionChoice[] {
  if (!config) return [{ value: "draft", label: "v1 (Draft)", committed: false }];
  const published = config.published_at ? Math.max(1, config.published_revision ?? 1) : 0;
  const versions: VersionChoice[] = [];
  if (config.has_unpublished_changes || !published) {
    versions.push({ value: "draft", label: `v${published + 1} (Draft)`, committed: false });
  }
  if (published) versions.push({ value: `v${published}`, label: `v${published}`, committed: true });
  return versions;
}

/** The workspace's agents with their versions, its numbers, and whether this person may change them. */
export async function loadDeployData(): Promise<DeployData & { businessId: string | null; session: Awaited<ReturnType<typeof requireDashboardAccess>> }> {
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const admin = createAdminClient();
  if (!business || !admin) {
    return { agents: [], numbers: [], canManage: false, businessId: business?.id ?? null, session };
  }

  const [canManage, numbers, configs] = await Promise.all([
    canManageBusiness(admin, session, business.id),
    listNumbers(admin, business.id),
    admin.from("agent_configs").select("ai_employee_id, published_revision, draft_revision, has_unpublished_changes, published_at").eq("business_id", business.id),
  ]);
  const byAgent = new Map(((configs.data ?? []) as ConfigRow[]).map((c) => [c.ai_employee_id, c]));

  const agents: AgentChoice[] = workspace.aiEmployees.map((a) => ({ id: a.id, name: a.name, status: a.status, versions: versionsOf(byAgent.get(a.id)) }));
  return {
    agents,
    numbers: numbers.map((n) => ({ id: n.id, number: n.number, provider: n.provider, agentId: n.agentId, incomingOn: n.incomingOn, status: n.status, channels: n.channels })),
    canManage,
    businessId: business.id,
    session,
  };
}
