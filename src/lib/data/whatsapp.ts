import type { CampaignSetupData } from "@/components/whatsapp/CampaignSetup";
import { whatsAppToolId } from "@/lib/cartesia/whatsapp-tool";
import type {
  AiEmployee,
  WhatsAppAsset,
  WhatsAppConversation,
  WhatsAppMessage,
  WhatsAppSender,
  WhatsAppTemplate,
} from "@/lib/database.types";
import type { LeadWithCalls } from "@/lib/data/leads";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { loadTemplateStates } from "@/lib/whatsapp/connect";
import { viewLinks } from "@/lib/whatsapp/files";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import { sendsOwnTemplate } from "@/lib/whatsapp/sender-kind";
import { sanitizeWhatsAppSettings, type WhatsAppSettings } from "@/lib/whatsapp/settings";

export type SenderSummary = Pick<WhatsAppSender, "display_phone" | "verified_name" | "status" | "enabled" | "quality_rating">;

export type ConversationItem = WhatsAppConversation & { leadName: string | null };

export type WhatsAppOverview = {
  /** False until the phase 27 migration has run. */
  ready: boolean;
  sender: SenderSummary | null;
  conversations: ConversationItem[];
};

const CONVERSATION_LIMIT = 100;
const MESSAGE_LIMIT = 300;

/** The business's number and its conversations, newest first. Read as the signed-in user, so row security applies. */
export async function getWhatsAppOverview(businessId: string): Promise<WhatsAppOverview> {
  const supabase = await createClient();
  if (!supabase) return { ready: false, sender: null, conversations: [] };

  const [sender, conversations] = await Promise.all([
    // Named columns only: the token columns are not readable by signed-in users.
    supabase
      .from("whatsapp_senders")
      .select("display_phone, verified_name, status, enabled, quality_rating")
      .eq("business_id", businessId)
      .maybeSingle(),
    supabase
      .from("whatsapp_conversations")
      .select("*")
      .eq("business_id", businessId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(CONVERSATION_LIMIT),
  ]);
  if (beforeWhatsAppMigration(sender.error) || beforeWhatsAppMigration(conversations.error)) {
    return { ready: false, sender: null, conversations: [] };
  }

  const list = conversations.data ?? [];
  const leadIds = [...new Set(list.map((c) => c.lead_id).filter((id): id is string => Boolean(id)))];
  const { data: leads } = leadIds.length
    ? await supabase.from("leads").select("id, name").in("id", leadIds)
    : { data: [] as { id: string; name: string }[] };
  const nameOf = new Map((leads ?? []).map((lead) => [lead.id, lead.name]));

  return {
    ready: true,
    sender: sender.data ?? null,
    conversations: list.map((c) => ({ ...c, leadName: c.lead_id ? (nameOf.get(c.lead_id) ?? null) : null })),
  };
}

export type ThreadMessage = WhatsAppMessage & {
  assetTitle: string | null;
  /** A short-lived link to the photo or file, when there is one to show. */
  mediaUrl: string | null;
  mediaKind: string | null;
};

export type Thread = {
  conversation: WhatsAppConversation;
  messages: ThreadMessage[];
  lead: LeadWithCalls | null;
  /** Whether free-form messages can be sent now: within 24 hours of the customer's last message. */
  windowOpen: boolean;
};

/** One conversation with its messages, oldest first, and the lead it belongs to. */
export async function getWhatsAppThread(businessId: string, conversationId: string): Promise<Thread | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  const { data: conversation } = await supabase
    .from("whatsapp_conversations")
    .select("*")
    .eq("business_id", businessId)
    .eq("id", conversationId)
    .maybeSingle();
  if (!conversation) return null;

  const [{ data: messages }, { data: lead }] = await Promise.all([
    supabase
      .from("whatsapp_messages")
      .select("*")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: true })
      .limit(MESSAGE_LIMIT),
    conversation.lead_id
      ? supabase.from("leads").select("*, call_attempts(*)").eq("id", conversation.lead_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const list = messages ?? [];

  const assetIds = [...new Set(list.map((m) => m.asset_id).filter((id): id is string => Boolean(id)))];
  const { data: assets } = assetIds.length
    ? await supabase.from("whatsapp_assets").select("id, title, kind, storage_path").in("id", assetIds)
    : { data: [] as { id: string; title: string; kind: string; storage_path: string }[] };
  const assetOf = new Map((assets ?? []).map((asset) => [asset.id, asset]));

  const pathOf = (m: WhatsAppMessage) => m.media_storage_path ?? (m.asset_id ? assetOf.get(m.asset_id)?.storage_path : undefined);
  // The rows were read under row security above, so signing their files with the service role shows nothing new.
  const admin = createAdminClient();
  const links = admin ? await viewLinks(admin, list.map(pathOf).filter((p): p is string => Boolean(p))) : {};

  return {
    conversation,
    windowOpen: Boolean(conversation.window_expires_at && Date.parse(conversation.window_expires_at) > Date.now()),
    lead: (lead as LeadWithCalls | null) ?? null,
    messages: list.map((m) => {
      const asset = m.asset_id ? assetOf.get(m.asset_id) : undefined;
      const path = pathOf(m);
      return {
        ...m,
        assetTitle: asset?.title ?? null,
        mediaUrl: path ? (links[path] ?? null) : null,
        mediaKind: asset?.kind ?? (m.media_mime_type?.split("/")[0] === "image" ? "image" : m.media_storage_path ? m.kind : null),
      };
    }),
  };
}

export type MaterialView = WhatsAppAsset & { url: string | null };

export type WhatsAppSetup = {
  sender: Pick<
    WhatsAppSender,
    | "display_phone"
    | "verified_name"
    | "status"
    | "enabled"
    | "phone_number_id"
    | "waba_id"
    | "meta_business_id"
    | "onboarding_type"
    | "provider"
    | "connected_at"
    | "history_sync_status"
    | "history_sync_progress"
    | "sync_error"
  > | null;
  templates: Pick<WhatsAppTemplate, "name" | "language" | "status" | "rejected_reason">[];
  materials: MaterialView[];
  settings: WhatsAppSettings;
};

const SAVED_ON = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** What the AiSensy and Meta setup forms show, from what the page has read. Never the key or token itself. */
export function campaignSetupData(
  sender: Pick<WhatsAppSender, "provider" | "connected_at" | "phone_number_id" | "waba_id" | "display_phone"> | null,
  settings: WhatsAppSettings,
  materials: Pick<WhatsAppAsset, "kind" | "enabled">[],
  names: { businessName: string; agentName: string }
): CampaignSetupData {
  const on = materials.filter((m) => m.enabled);
  const provider = sender?.provider ?? "meta";
  return {
    saved:
      sender && sendsOwnTemplate(sender)
        ? {
            provider,
            on: SAVED_ON.format(new Date(sender.connected_at)),
            // An AiSensy number's id is the platform's own placeholder.
            phoneNumberId: provider === "meta" ? sender.phone_number_id : null,
            displayPhone: sender.display_phone,
          }
        : null,
    campaign: settings.campaign,
    duringCallAvailable: Boolean(whatsAppToolId()),
    files: { image: on.filter((m) => m.kind === "image").length, document: on.filter((m) => m.kind === "document").length },
    ...names,
  };
}

/**
 * Everything the WhatsApp setup screen shows for one business. Read with the service role, since
 * a number in the platform's own account has templates no single business owns; callers must
 * have checked the viewer's access to the business first, as the dashboard pages do.
 */
export async function getWhatsAppSetup(businessId: string, employees: Pick<AiEmployee, "whatsapp_settings">[]): Promise<WhatsAppSetup> {
  const admin = createAdminClient();
  const settings = sanitizeWhatsAppSettings(employees[0]?.whatsapp_settings);
  if (!admin) return { sender: null, templates: [], materials: [], settings };

  const [{ data: row }, { data: assets }] = await Promise.all([
    // Every column, so this works whether or not the phase 29 migration has added provider; only
    // the ones below leave this function, never the token or secrets.
    admin.from("whatsapp_senders").select("*").eq("business_id", businessId).maybeSingle(),
    admin.from("whatsapp_assets").select("*").eq("business_id", businessId).order("sort_order"),
  ]);
  const sender: WhatsAppSetup["sender"] = row
    ? {
        display_phone: row.display_phone,
        verified_name: row.verified_name,
        status: row.status,
        enabled: row.enabled,
        phone_number_id: row.phone_number_id,
        waba_id: row.waba_id,
        meta_business_id: row.meta_business_id,
        onboarding_type: row.onboarding_type,
        provider: row.provider ?? "meta",
        connected_at: row.connected_at,
        history_sync_status: row.history_sync_status,
        history_sync_progress: row.history_sync_progress,
        sync_error: row.sync_error,
      }
    : null;
  const list = assets ?? [];
  const [templates, links] = await Promise.all([
    sender ? loadTemplateStates(admin, sender.waba_id) : Promise.resolve([]),
    viewLinks(admin, list.map((a) => a.storage_path)),
  ]);
  return {
    sender: sender ?? null,
    templates,
    materials: list.map((asset) => ({ ...asset, url: links[asset.storage_path] ?? null })),
    settings,
  };
}
