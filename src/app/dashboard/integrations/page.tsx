import type { CalendarSummary } from "@/components/integrations/GoogleCalendar";
import type { MetaPageSummary } from "@/components/owner/MetaLeadAds";
import { canManageBusiness } from "@/lib/auth/access";
import { requireDashboardAccess } from "@/lib/auth/session";
import type { WhatsAppSender } from "@/lib/database.types";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { getGoogleConfig } from "@/lib/google/calendar";
import { getMetaConfig } from "@/lib/meta/graph";
import { publicBaseUrl } from "@/lib/public-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { IntegrationsView } from "@/v2/integrations/IntegrationsView";

import { googleNotice, metaNotice } from "./notices";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Integrations: WhatsApp (its own page under this one), Google Calendar and Facebook & Instagram lead
 * ads, which work today, and the MCP tools catalog. Connect redirects come back here with a notice.
 */
export default async function IntegrationsPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const session = await requireDashboardAccess();
  const workspace = await getOwnerWorkspace(session.userId);
  const business = workspace.primaryBusiness;
  const admin = createAdminClient();
  const formUrl = business ? `${await publicBaseUrl()}/f/${business.id}` : "";

  if (!business || !admin) {
    return (
      <IntegrationsView
        canManage={false}
        whatsapp="not set up"
        calendar={{ configured: false, initial: null, notice: null }}
        meta={{ configured: false, pages: [], notice: null, formUrl }}
      />
    );
  }

  const [canManage, whatsApp, metaPages, calendar] = await Promise.all([
    canManageBusiness(admin, session, business.id),
    // Every column, so this works whether or not provider exists yet; tokens never leave the server.
    admin.from("whatsapp_senders").select("*").eq("business_id", business.id).maybeSingle(),
    admin.from("meta_page_connections").select("id, page_name, last_lead_at, last_error, created_at").eq("business_id", business.id).order("created_at"),
    admin.from("google_calendar_connections").select("google_email, last_event_at, last_error, created_at").eq("business_id", business.id).maybeSingle(),
  ]);

  const sender = whatsApp.data as WhatsAppSender | null;
  const whatsappStatus = !sender ? "not set up" : !sender.enabled ? "turned off" : sender.status === "connected" ? "connected" : String(sender.status);

  return (
    <IntegrationsView
      canManage={canManage}
      whatsapp={whatsappStatus}
      calendar={{ configured: Boolean(getGoogleConfig()), initial: (calendar.data as CalendarSummary | null) ?? null, notice: googleNotice(query) }}
      meta={{ configured: Boolean(getMetaConfig()), pages: (metaPages.data as MetaPageSummary[] | null) ?? [], notice: metaNotice(query), formUrl }}
    />
  );
}
