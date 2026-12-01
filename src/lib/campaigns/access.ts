import { canManageBusiness } from "@/lib/auth/access";
import type { SessionContext } from "@/lib/auth/session";
import type { Campaign } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

/** The agent id in a request when it is one of the business's own agents; null otherwise, so ids cannot be probed. */
export async function ownAgentId(
  supabase: NonNullable<ReturnType<typeof createAdminClient>>,
  businessId: string,
  value: unknown
): Promise<string | null> {
  if (typeof value !== "string" || !value) return null;
  const { data } = await supabase.from("ai_employees").select("id").eq("id", value).eq("business_id", businessId).maybeSingle();
  return data?.id ?? null;
}

/** Returns the campaign only if the caller may manage it; otherwise null, so ids cannot be probed. */
export async function loadManageableCampaign(session: SessionContext, id: string) {
  const supabase = createAdminClient();
  if (!supabase) return { supabase: null, campaign: null };

  const { data: campaign } = await supabase.from("campaigns").select("*").eq("id", id).maybeSingle<Campaign>();
  if (!campaign || !(await canManageBusiness(supabase, session, campaign.business_id))) {
    return { supabase, campaign: null };
  }
  return { supabase, campaign };
}
