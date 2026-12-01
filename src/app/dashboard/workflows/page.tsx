import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { WorkflowsView } from "@/v2/workflows/WorkflowsView";

/** Workflows: multi-step call flows. */
export default async function WorkflowsPage() {
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const admin = createAdminClient();
  const business = workspace.primaryBusiness;
  const canManage = admin && business ? await canManageBusiness(admin, session, business.id) : false;
  return <WorkflowsView canManage={canManage} />;
}
