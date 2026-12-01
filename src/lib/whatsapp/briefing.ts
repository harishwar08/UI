import type { SupabaseClient } from "@supabase/supabase-js";

import { whatsAppToolId, WHATSAPP_TOOL_NAME } from "@/lib/cartesia/whatsapp-tool";
import type { Database, WhatsAppAsset } from "@/lib/database.types";
import { sendsOwnTemplate } from "@/lib/whatsapp/sender-kind";
import { loadBusinessSender } from "@/lib/whatsapp/senders";
import { sanitizeWhatsAppSettings, type WhatsAppCampaign } from "@/lib/whatsapp/settings";

type AdminClient = SupabaseClient<Database>;
export type BriefingAsset = Pick<WhatsAppAsset, "title" | "tags" | "kind">;

const LISTED = 30;
const KIND_LABEL: Record<WhatsAppAsset["kind"], string> = { image: "photo", document: "document", video: "video" };

function fileLines(assets: BriefingAsset[]): string[] {
  return assets.slice(0, LISTED).map((asset) => {
    const tags = asset.tags.map((tag) => tag.trim()).filter(Boolean);
    return `- ${asset.title} (${KIND_LABEL[asset.kind]}${tags.length ? `; ${tags.join(", ")}` : ""})`;
  });
}

/**
 * What the agent is told about WhatsApp: exactly which files the business can send, and how
 * to promise them. Empty when there is nothing that could open a chat (a follow-up opens with
 * a photo or a document), so the agent never offers what can't be sent.
 */
export function whatsAppBriefing(assets: BriefingAsset[]): string {
  if (!assets.some((asset) => asset.kind !== "video")) return "";
  return [
    "WHATSAPP FOLLOW-UP:",
    "Right after this call, the business can send the customer these on WhatsApp:",
    ...fileLines(assets),
    "If the customer asks for details, photos, a brochure or anything on this list, say you will send it on WhatsApp right after the call, and ask whether this number is on WhatsApp. If they give another number for WhatsApp, repeat it back to confirm it. Never promise anything that is not on this list, and never say it has already been sent.",
  ].join("\n");
}

/**
 * For a number that sends its owner's template (AiSensy, or Meta on the owner's token): when it
 * goes, and what the agent may say about it. With
 * `toolReady`, the agent sends it mid-call through the tool when the owner's words say to.
 * Empty when it can't send at all: no campaign, or a header file the business doesn't have.
 */
export function campaignBriefing(campaign: WhatsAppCampaign | null, assets: BriefingAsset[], toolReady: boolean): string {
  if (!campaign) return "";
  const files = campaign.header === "none" ? [] : assets.filter((asset) => asset.kind === campaign.header);
  if (campaign.header !== "none" && !files.length) return "";
  const during = campaign.duringCall && toolReady;
  if (!during && !campaign.afterCall) return "";

  const lines = ["WHATSAPP MESSAGE:"];
  if (files.length) lines.push("The business's WhatsApp message comes with one of these:", ...fileLines(files));
  if (during) {
    lines.push(
      `You can send the customer the business's WhatsApp message during this call with the ${WHATSAPP_TOOL_NAME} tool.`,
      // The owner's words are often a word or two ("Details"), so a caller asking is always enough.
      `Whenever the customer asks you to send anything on WhatsApp (details, photos, a brochure, the price list, the location), call ${WHATSAPP_TOOL_NAME} right then, while you are still talking. Don't leave it for after the call, and don't ask them again whether they want it.`,
      ...(campaign.duringCallWhen ? [`Also send it when: ${campaign.duringCallWhen}`] : []),
      `Call ${WHATSAPP_TOOL_NAME} only once. It goes to the number they are on; if the customer wants it on another number, repeat the number back to confirm it, then pass it as phone. Pass what they asked for as asked_for. Then say what the tool tells you to.`
    );
  }
  if (campaign.afterCall && campaign.afterCallTo === "everyone") {
    lines.push(
      during
        ? "If it isn't sent during the call, it goes to them on WhatsApp right after the call anyway."
        : "Every customer gets a WhatsApp message from the business right after this call. If they ask for details, say they will get them on WhatsApp right after the call."
    );
  } else if (campaign.afterCall) {
    lines.push(
      during
        ? "If the customer asks for details but you don't send them during the call, say you will send them on WhatsApp right after the call."
        : "If the customer asks for details, say you will send them on WhatsApp right after the call, and ask whether this number is on WhatsApp. If they give another number for WhatsApp, repeat it back to confirm it."
    );
  }
  lines.push(
    files.length
      ? "Never promise anything that is not on this list, and never say a message has been sent unless the tool said so."
      : "Never say a message has been sent unless the tool said so."
  );
  return lines.join("\n");
}

type Employee = { id: string; business_id: string | null };

/** What decides an employee's WhatsApp briefing, or null when it has none (including before phase 27). */
async function loadWhatsAppSetup(supabase: AdminClient, employee: Employee) {
  if (!employee.business_id) return null;
  const [settings, sender, assets] = await Promise.all([
    supabase.from("ai_employees").select("whatsapp_settings").eq("id", employee.id).maybeSingle(),
    loadBusinessSender(supabase, employee.business_id),
    supabase
      .from("whatsapp_assets")
      .select("title, tags, kind")
      .eq("business_id", employee.business_id)
      .eq("enabled", true)
      .order("sort_order"),
  ]);
  if (settings.error || assets.error || !sender) return null;
  const whatsapp = sanitizeWhatsAppSettings(settings.data?.whatsapp_settings);
  if (!whatsapp.enabled) return null;
  return { ownTemplate: sendsOwnTemplate(sender), campaign: whatsapp.campaign, assets: assets.data ?? [] };
}

/**
 * The WhatsApp briefing for an AI employee's calls, or "" when its WhatsApp is off, the
 * business has no number that can send, or nothing to send (including before phase 27).
 * Without `duringCall` (the agent's own switch, or a test that has no tools), it only ever
 * promises the message after the call. `toolReady`: the agent has the send_whatsapp tool; by
 * default, when the platform made it in Cartesia.
 */
export async function loadWhatsAppBriefing(
  supabase: AdminClient,
  employee: Employee,
  duringCall = true,
  toolReady = Boolean(whatsAppToolId())
): Promise<string> {
  try {
    const setup = await loadWhatsAppSetup(supabase, employee);
    if (!setup) return "";
    if (setup.ownTemplate) return campaignBriefing(setup.campaign, setup.assets, duringCall && toolReady);
    return whatsAppBriefing(setup.assets);
  } catch {
    return "";
  }
}

/**
 * Whether an employee's agent should carry the send_whatsapp tool: its business's own template
 * goes during calls, and `duringCall` (the agent's own switch) lets it.
 */
export async function wantsWhatsAppTool(supabase: AdminClient, employee: Employee, duringCall = true): Promise<boolean> {
  if (!duringCall) return false;
  const setup = await loadWhatsAppSetup(supabase, employee);
  return Boolean(setup?.ownTemplate && setup.campaign?.duringCall && campaignBriefing(setup.campaign, setup.assets, true));
}
