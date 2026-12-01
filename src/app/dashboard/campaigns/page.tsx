import { getCampaigns } from "@/lib/data/campaigns";
import { CampaignsView, type CampaignRow } from "@/v2/campaigns/CampaignsView";
import { loadDeployData } from "@/v2/deploy/kit/load";

/** Outbound campaigns: the business's campaigns, and the dialog that schedules a new one. */
export default async function CampaignsPage() {
  const { agents, numbers, canManage, businessId } = await loadDeployData();
  const campaigns = businessId ? await getCampaigns(businessId) : [];
  const rows: CampaignRow[] = campaigns.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    total: c.total,
    done: c.done,
    pickedUp: c.pickedUp,
    createdAt: c.created_at,
    agentName: agents.find((a) => a.id === c.ai_employee_id)?.name ?? agents[0]?.name ?? "Agent",
  }));
  return <CampaignsView campaigns={rows} agents={agents} numbers={numbers} canManage={canManage} />;
}
