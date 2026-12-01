import { redirect } from "next/navigation";

import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import type { DeliveryTarget } from "@/lib/database.types";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { SettingsView } from "@/v2/settings/SettingsView";
import { settingsTab } from "@/v2/settings/tabs";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Settings, as the reference: API Key, Secrets and Webhooks (call results POSTed to the owner's URL). */
export default async function SettingsPage({ searchParams }: PageProps) {
  const query = await searchParams;
  if (query.section === "integrations") redirect("/dashboard/integrations");
  if (query.section === "billing") redirect("/dashboard/usage");

  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const admin = createAdminClient();

  const [canManage, targets] = await Promise.all([
    business && admin ? canManageBusiness(admin, session, business.id) : false,
    business && admin
      ? admin.from("delivery_targets").select("*").eq("business_id", business.id).eq("kind", "webhook").order("created_at").then((r) => (r.data as DeliveryTarget[] | null) ?? [])
      : [],
  ]);

  // The signing secret reaches the browser only for people who may manage webhooks.
  const webhooks = targets.map((t) => (canManage ? t : { ...t, secret: "" }));

  return (
    <SettingsView
      data={{
        tab: settingsTab(query.tab, query.section),
        workspaceId: business?.id ?? null,
        orgId: session.userId,
        ownerName: session.profile.full_name?.trim() || session.email,
        canManage,
        webhooks,
      }}
    />
  );
}
