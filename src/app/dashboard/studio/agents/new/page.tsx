import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { AgentWizard } from "@/components/studio/AgentWizard";
import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { suggestedTemplate } from "@/lib/studio/templates";
import { createAdminClient } from "@/lib/supabase/admin";

/** A new agent: what it does, a description AI turns into a draft (or a template), then a review. */
export default async function NewStudioAgentPage() {
  const session = await requireDashboardAccess();
  const business = (await getOwnerWorkspace(session.userId)).primaryBusiness;
  const supabase = createAdminClient();
  if (!business || !supabase) notFound();
  if (!(await canManageBusiness(supabase, session, business.id))) notFound();

  return (
    <div>
      <PageHeader
        title="New agent"
        description="Say what the agent should do. You'll see its script before anything is saved, and it takes no calls until you publish it."
        breadcrumbs={[{ label: "Agents Studio", href: "/dashboard/studio/agents" }, { label: "New agent" }]}
      />
      <AgentWizard business={{ name: business.name, industry: business.industry }} suggested={suggestedTemplate(business.industry)} />
    </div>
  );
}
