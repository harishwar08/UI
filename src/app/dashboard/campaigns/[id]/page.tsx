import { notFound } from "next/navigation";

import { CampaignContacts } from "@/components/campaigns/CampaignContacts";
import { EditCampaignSettings } from "@/components/campaigns/EditCampaignSettings";
import { LiveRefresh } from "@/components/campaigns/LiveRefresh";
import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import { campaignAgentId } from "@/lib/campaigns/agents";
import { isWithinWindow } from "@/lib/campaigns/engine";
import { getCampaignDetail } from "@/lib/data/campaigns";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { CampaignHeader } from "@/v2/campaigns/CampaignHeader";
import { PageBody } from "@/v2/shell/PageHeader";

function pct(part: number, whole: number): string {
  return whole ? `${Math.round((part / whole) * 100)}%` : "—";
}

type PageProps = { params: Promise<{ id: string }> };

/** One campaign: its funnel in stat tiles, its calling rules, and every contact's calls. */
export default async function CampaignPage({ params }: PageProps) {
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  if (!business) notFound();

  const detail = await getCampaignDetail(business.id, (await params).id);
  if (!detail) notFound();

  const { campaign, contacts, funnel } = detail;
  const admin = createAdminClient();
  const canManage = admin ? await canManageBusiness(admin, session, business.id) : false;
  const callable = contacts.filter((c) => c.status !== "do_not_call").length;
  const agents = workspace.aiEmployees.map(({ id, name, status }) => ({ id, name, status }));
  const agent = agents.find((a) => a.id === campaignAgentId(agents, campaign.ai_employee_id));
  const live = campaign.status === "running" || contacts.some((c) => c.leads?.callback_status === "scheduled" || c.leads?.callback_status === "calling");

  const tiles = [
    { label: "Contacts", value: funnel.contacts, hint: `${callable} callable` },
    { label: "Called", value: funnel.called, hint: `${pct(funnel.called, callable)} of list` },
    { label: "Picked up", value: funnel.pickedUp, hint: `${pct(funnel.pickedUp, funnel.called)} connect rate` },
    { label: "Interested", value: funnel.interested, hint: `${pct(funnel.interested, funnel.pickedUp)} of picked up` },
    { label: "Not interested", value: funnel.notInterested, hint: `${pct(funnel.notInterested, funnel.pickedUp)} of picked up` },
    { label: "Appointments", value: funnel.visits, hint: "booked on calls" },
  ];

  return (
    <>
      {live ? <LiveRefresh seconds={10} /> : null}
      <CampaignHeader id={campaign.id} name={campaign.name} status={campaign.status} canManage={canManage} />
      <PageBody className="space-y-8">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-rf-muted">
          <span>
            {agent ? `${agent.name} calls` : "Calls"} {campaign.window_start.slice(0, 5)}–{campaign.window_end.slice(0, 5)} IST · up to {campaign.max_concurrent} at a time · {campaign.max_attempts}{" "}
            {campaign.max_attempts === 1 ? "try" : "tries"} per number
          </span>
          {campaign.status === "running" && !isWithinWindow(campaign) && <span className="text-rf-warn">· Outside calling hours, resumes at {campaign.window_start.slice(0, 5)}</span>}
          {canManage && campaign.status !== "completed" && <EditCampaignSettings campaign={campaign} agents={agents} variant="link" label="Edit" />}
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-rf-line bg-rf-card p-1.5 sm:grid-cols-3 xl:grid-cols-6">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-xl px-3.5 py-3 transition-colors hover:bg-rf-tile">
              <p className="text-[12px] text-rf-muted">{t.label}</p>
              <p className="mt-1 text-[22px] font-medium tabular-nums tracking-[-0.02em]">{t.value}</p>
              <p className="text-[11px] text-rf-subtle">{t.hint}</p>
            </div>
          ))}
        </div>

        <section>
          <h2 className="text-[15px] font-medium">Contacts <span className="text-[12.5px] font-normal text-rf-subtle">· {contacts.length}</span></h2>
          <CampaignContacts contacts={contacts} campaignId={campaign.id} canManage={canManage} timeZone={campaign.time_zone} maxAttempts={campaign.max_attempts} />
        </section>
      </PageBody>
    </>
  );
}
