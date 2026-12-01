import { after, NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { loadManageableCampaign, ownAgentId } from "@/lib/campaigns/access";
import { runCampaignTick } from "@/lib/campaigns/engine";
import { readCallingSettings, SHORT_RETRIES_OFF } from "@/lib/campaigns/settings";
import type { Campaign } from "@/lib/database.types";
import { resolveEmployeeId } from "@/lib/leads/create-lead";
import { hasCallingNumber, NO_NUMBER } from "@/lib/numbers/lines";
import type { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };
type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

const TRANSITIONS: Record<string, { from: Campaign["status"][]; to: Campaign["status"] }> = {
  start: { from: ["draft"], to: "running" },
  pause: { from: ["running"], to: "paused" },
  resume: { from: ["paused"], to: "running" },
};

export async function PATCH(request: Request, { params }: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { supabase, campaign } = await loadManageableCampaign(session, (await params).id);
  if (!supabase || !campaign) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (body?.action === "settings") return updateSettings(supabase, campaign, body);
  const transition = TRANSITIONS[body?.action as string];
  if (!transition) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  if (!transition.from.includes(campaign.status)) {
    return NextResponse.json({ error: `A ${campaign.status} campaign cannot ${body.action}.` }, { status: 409 });
  }
  // The platform's number is for our own accounts (phase 58); say so now rather than sit idle.
  if (transition.to === "running") {
    const agentId = await resolveEmployeeId(supabase, campaign.business_id, campaign.ai_employee_id);
    if (!(await hasCallingNumber(supabase, campaign.business_id, agentId))) return NextResponse.json({ error: NO_NUMBER }, { status: 409 });
  }

  const { data: updated } = await supabase
    .from("campaigns")
    .update({
      status: transition.to,
      ...(body.action === "start" ? { started_at: new Date().toISOString() } : {}),
    })
    .eq("id", campaign.id)
    .eq("status", campaign.status)
    .select("*")
    .single();

  if (transition.to === "running") {
    // Dial the first batch now instead of waiting up to a minute for the scheduler.
    after(() => runCampaignTick(supabase, { campaignId: campaign.id }).then(() => undefined));
  }

  return NextResponse.json({ campaign: updated });
}

/**
 * Changes which agent calls, when, how many at once and how it retries, at any point before
 * it completes. The engine reads them on every tick, so they apply from the next call;
 * retries already scheduled keep their time.
 */
async function updateSettings(supabase: AdminClient, campaign: Campaign, body: Record<string, unknown>) {
  if (campaign.status === "completed") {
    return NextResponse.json({ error: "This campaign has finished, so its settings can't change." }, { status: 409 });
  }
  const calling = readCallingSettings(body);
  if ("error" in calling) return NextResponse.json({ error: calling.error }, { status: 400 });
  const aiEmployeeId = body.aiEmployeeId === undefined ? campaign.ai_employee_id : await ownAgentId(supabase, campaign.business_id, body.aiEmployeeId);
  if (!aiEmployeeId && body.aiEmployeeId !== undefined) return NextResponse.json({ error: "Pick the agent that makes the calls." }, { status: 400 });

  const { data: updated, error } = await supabase
    .from("campaigns")
    .update({ ...calling.settings, ai_employee_id: aiEmployeeId })
    .eq("id", campaign.id)
    .select("*")
    .single();
  if (error?.code === "23514" && calling.settings.retry_after_minutes < 15) {
    return NextResponse.json({ error: SHORT_RETRIES_OFF }, { status: 400 });
  }
  if (error || !updated) return NextResponse.json({ error: "Could not save the settings." }, { status: 500 });

  // Fewer tries than before: anyone queued for a retry they no longer get is done.
  if (calling.settings.max_attempts < campaign.max_attempts) {
    await supabase
      .from("campaign_contacts")
      .update({ status: "unreachable" })
      .eq("campaign_id", campaign.id)
      .eq("status", "queued")
      .gte("attempts", calling.settings.max_attempts);
  }

  // Hours that now include the present start dialling at once, not at the scheduler's next minute.
  if (updated.status === "running") {
    after(() => runCampaignTick(supabase, { campaignId: campaign.id }).then(() => undefined));
  }

  return NextResponse.json({ campaign: updated });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { supabase, campaign } = await loadManageableCampaign(session, (await params).id);
  if (!supabase || !campaign) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (campaign.status === "running") {
    return NextResponse.json({ error: "Pause the campaign before deleting it." }, { status: 409 });
  }

  // Leads and call history stay: they are the business's records, not the campaign's.
  await supabase.from("campaigns").delete().eq("id", campaign.id);
  return NextResponse.json({ deleted: true });
}
