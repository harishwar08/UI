import type { SupabaseClient } from "@supabase/supabase-js";

import type { AgentOwner } from "@/lib/cartesia/agents";
import type { Database, WhatsAppAsset } from "@/lib/database.types";
import { publishedActions, whatsappDuringCallOn } from "@/lib/studio/agent-actions";
import { sanitizeAgentConfig } from "@/lib/studio/agent-config";
import { toE164 } from "@/lib/phone";
import { sendAisensyCampaign } from "@/lib/whatsapp/aisensy";
import { conversationFor } from "@/lib/whatsapp/conversations";
import { sendLink } from "@/lib/whatsapp/files";
import { getWhatsAppProvider } from "@/lib/whatsapp/index";
import { pickFollowupAssets } from "@/lib/whatsapp/match-assets";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import type { SendResult } from "@/lib/whatsapp/provider";
import { readWhatsAppRequest } from "@/lib/whatsapp/request";
import { sendsOwnTemplate } from "@/lib/whatsapp/sender-kind";
import { loadBusinessSender, type ConnectedSender } from "@/lib/whatsapp/senders";
import { sanitizeWhatsAppSettings, type WhatsAppCampaign } from "@/lib/whatsapp/settings";
import { greetingName } from "@/lib/whatsapp/templates";

type AdminClient = SupabaseClient<Database>;

/**
 * Sending the owner's own template, through AiSensy's campaign or straight to Meta on the owner's
 * token: during the call, when the agent's send_whatsapp tool asks (sendCampaignDuringCall), after it
 * (sendCampaignAfterCall), or as the owner's test. One customer gets it once per call, whichever
 * comes first, and a call sends it during the call to one number.
 */

export type CampaignOutcome = { sent: true; files: number } | { sent: false; reason: string };

/** The reason a call sends nothing because nobody asked; the call log leaves it out. */
export const NOT_ASKED = "the caller did not ask for WhatsApp";

const skip = (reason: string): CampaignOutcome => ({ sent: false, reason });

// A second send to the same customer this soon is the same call's: the tool called twice, or the
// after-call send behind a send during the call.
const REPEAT_WINDOW_MS = 30 * 60_000;

// The claim's unique index refused it: this call has sent already (phase 27's file per attempt, or
// phase 53's one send during a call).
const SENT_THIS_CALL = "already sent for this call";

/** What a campaign's values are filled from. */
export type CampaignContext = {
  customerName: string | null;
  /** E.164. */
  customerPhone: string;
  businessName: string;
  agentName: string;
  /** What the caller asked for, in English, e.g. ["photos", "price list"]. */
  askedFor: string[];
};

/** The values for the template's {{1}}, {{2}}…, in order. WhatsApp rejects an empty one, so none is. */
export function campaignParams(campaign: WhatsAppCampaign, context: CampaignContext): string[] {
  const business = context.businessName.trim() || "us";
  return campaign.variables.map((variable) => {
    switch (variable.source) {
      case "customer_name":
        return greetingName(context.customerName);
      case "business_name":
        return business;
      case "agent_name":
        return context.agentName.trim() || business;
      case "customer_phone":
        return context.customerPhone;
      case "asked_for":
        return context.askedFor.length ? context.askedFor.join(", ").slice(0, 200) : "the details";
      case "custom":
        return variable.text || "-";
    }
  });
}

type HeaderAsset = Pick<WhatsAppAsset, "id" | "kind" | "title" | "tags" | "is_default" | "enabled" | "sort_order" | "storage_path" | "file_name">;

/** The file for the template's header: the one of its kind that best fits what was asked for. */
export function headerFile<T extends HeaderAsset>(assets: T[], header: WhatsAppCampaign["header"], askedFor: string[]): T | null {
  if (header === "none") return null;
  return pickFollowupAssets(
    assets.filter((asset) => asset.kind === header),
    askedFor,
    1
  )[0] ?? null;
}

const MISSING_FILE: Record<"image" | "document", string> = {
  image: "the business has no photo for the template's header",
  document: "the business has no document for the template's header",
};

/** The header's file as a link, or why there is none. */
async function headerMedia(
  supabase: AdminClient,
  businessId: string,
  campaign: WhatsAppCampaign,
  askedFor: string[]
): Promise<{ media?: { url: string; filename: string }; assetId: string | null } | { error: string }> {
  if (campaign.header === "none") return { assetId: null };
  const { data: assets } = await supabase
    .from("whatsapp_assets")
    .select("id, kind, title, tags, is_default, enabled, sort_order, storage_path, file_name")
    .eq("business_id", businessId)
    .eq("enabled", true);
  const file = headerFile(assets ?? [], campaign.header, askedFor);
  if (!file) return { error: MISSING_FILE[campaign.header] };
  const url = await sendLink(supabase, file.storage_path);
  if (!url) return { error: "The file could not be read from storage" };
  return { media: { url, filename: file.file_name || file.title }, assetId: file.id };
}

/** Which way a template goes, and the secret it goes with. */
export type CampaignSender = Pick<ConnectedSender, "provider" | "credentials">;

type Failure = Extract<SendResult, { ok: false }>;

/** Meta's answer to a template send, in words that say what to fix in the setup. */
function metaTemplateError(result: Failure, campaign: WhatsAppCampaign): Failure {
  const fix = (text: string): Failure => ({ ...result, error: `${text} (Meta: ${result.error})`.slice(0, 500) });
  switch (result.code) {
    case 190:
      return fix("Meta didn't accept the access token. Make a new permanent token for your system user and save it.");
    case 10:
    case 200:
      return fix("The token isn't allowed to send. Give it whatsapp_business_messaging, and give its system user your app and WhatsApp account.");
    case 100:
      return /does not exist|missing permission/i.test(result.error)
        ? fix("Meta can't find that Phone number ID with this token. Copy it again from WhatsApp → API Setup, and check the token's system user has your WhatsApp account.")
        : { ...result, error: `Meta: ${result.error}`.slice(0, 500) };
    case 132001:
      return fix(`Meta has no approved template named "${campaign.campaignName}" in "${campaign.language}". Use its exact name and language code from WhatsApp Manager.`);
    case 132000:
      return fix("The body variables don't match the template. Add one for each {{1}}, {{2}}… in its body, in the same order.");
    case 132012:
      return fix("The template's header doesn't match. Set File in the template's header to what the template has: a photo, a document or none.");
    case 132015:
    case 132016:
      return fix("Meta has paused or turned off this template. Check it in WhatsApp Manager.");
    case 131030:
      return fix("Meta's test number only sends to numbers on its list. Add yours under WhatsApp → API Setup → To, then try again.");
    case 131042:
      return fix("Meta stopped it over payment. Add a payment method in WhatsApp Manager.");
    case 133010:
      return fix("This number isn't switched on for the Cloud API yet. Finish adding it under WhatsApp → API Setup.");
    default:
      return { ...result, error: `Meta: ${result.error}`.slice(0, 500) };
  }
}

/** Sends the template once, the way the number sends: AiSensy's campaign API, or Meta's Cloud API. */
async function sendTemplate(
  sender: CampaignSender,
  campaign: WhatsAppCampaign,
  send: { to: string; userName: string; params: string[]; media?: { url: string; filename: string } }
): Promise<SendResult> {
  if (sender.provider === "aisensy") {
    return sendAisensyCampaign(sender.credentials.accessToken, {
      campaignName: campaign.campaignName,
      destination: send.to,
      userName: send.userName,
      templateParams: send.params,
      media: send.media,
    });
  }
  const result = await getWhatsAppProvider("meta").sendTemplate(sender.credentials, send.to, {
    name: campaign.campaignName,
    language: campaign.language,
    bodyParams: send.params,
    header: send.media && campaign.header !== "none" ? { kind: campaign.header, link: send.media.url, filename: send.media.filename } : undefined,
  });
  return result.ok ? result : metaTemplateError(result, campaign);
}

/**
 * Sends the campaign to one customer and logs it in their conversation, unless they just got it.
 * `callId` is set for a send during the call, which holds the call to one send whatever number it's to.
 * A Studio test call (`test`) sends each time: the owner tries it again and again on their own number.
 */
async function sendCampaign(
  supabase: AdminClient,
  sender: ConnectedSender,
  campaign: WhatsAppCampaign,
  send: { businessId: string; context: CampaignContext; leadId: string | null; callAttemptId: string | null; callId?: string; test?: boolean }
): Promise<CampaignOutcome> {
  const to = send.context.customerPhone;
  const conversation = await conversationFor(supabase, send.businessId, to, { leadId: send.leadId });
  if (conversation.opted_out_at) return skip("the customer replied STOP");

  // A send that failed doesn't count: the agent told the caller it would come after the call.
  const { data: recent } = send.test
    ? { data: null }
    : await supabase
        .from("whatsapp_messages")
        .select("id, call_attempt_id")
        .eq("conversation_id", conversation.id)
        .eq("source", "agent")
        .neq("status", "failed")
        .gte("created_at", new Date(Date.now() - REPEAT_WINDOW_MS).toISOString())
        .limit(1)
        .maybeSingle();
  if (recent) {
    // A send during an inbound call came before its attempt existed: it belongs to this one.
    if (send.callAttemptId && !recent.call_attempt_id) {
      await supabase.from("whatsapp_messages").update({ call_attempt_id: send.callAttemptId }).eq("id", recent.id);
    }
    return skip("already sent to this customer on this call");
  }

  const header = await headerMedia(supabase, send.businessId, campaign, send.context.askedFor);
  if ("error" in header) return skip(header.error);

  const params = campaignParams(campaign, send.context);
  const claim = (callId: string | undefined) =>
    supabase
      .from("whatsapp_messages")
      .insert({
        business_id: send.businessId,
        conversation_id: conversation.id,
        lead_id: send.leadId,
        call_attempt_id: send.callAttemptId,
        ...(callId ? { call_id: callId } : {}),
        direction: "out",
        source: "agent",
        kind: "template",
        template_name: campaign.campaignName,
        body: params.length ? `${campaign.campaignName}: ${params.join(" · ")}` : campaign.campaignName,
        asset_id: header.assetId,
        status: "queued",
      })
      .select("id")
      .single();
  let { data: row, error: claimError } = await claim(send.callId);
  if (send.callId && beforeWhatsAppMigration(claimError)) {
    // Before phase 53 there's no call_id to hold the call to one send; it still goes.
    console.warn("[WhatsApp] Phase 53 isn't applied, so a call isn't held to one send during it.");
    ({ data: row, error: claimError } = await claim(undefined));
  }
  if (claimError || !row) {
    return skip(claimError?.code === "23505" ? SENT_THIS_CALL : `could not log the message: ${claimError?.message}`);
  }

  const result = await sendTemplate(sender, campaign, {
    to,
    userName: greetingName(send.context.customerName) === "there" ? to : greetingName(send.context.customerName),
    params,
    media: header.media,
  });
  const now = new Date().toISOString();
  await supabase
    .from("whatsapp_messages")
    .update(
      result.ok
        ? { status: "sent", provider_message_id: result.messageId, sent_at: now }
        : { status: "failed", error: result.error, error_code: result.code }
    )
    .eq("id", row.id);
  if (!result.ok) return skip(result.error);

  await supabase.from("whatsapp_conversations").update({ last_message_at: now }).eq("id", conversation.id);
  return { sent: true, files: header.assetId ? 1 : 0 };
}

/** The AI employee's name and WhatsApp settings, and its business's name. */
async function loadSettings(supabase: AdminClient, businessId: string, employeeId: string | null) {
  const [{ data: employee }, { data: business }] = await Promise.all([
    employeeId
      ? supabase.from("ai_employees").select("name, whatsapp_settings").eq("id", employeeId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("businesses").select("name").eq("id", businessId).maybeSingle(),
  ]);
  return {
    settings: sanitizeWhatsAppSettings(employee?.whatsapp_settings),
    agentName: employee?.name ?? "",
    businessName: business?.name ?? "",
  };
}

type FinishedAttempt = {
  id: string;
  lead_id: string;
  business_id: string;
  status: string;
  whatsapp_requested?: boolean | null;
  whatsapp_request?: unknown;
};

/**
 * After a call on a number that sends its owner's template: sends it to a caller who asked for
 * details, or to everyone who answered, as the owner chose. Nothing when it already went during the call.
 */
export async function sendCampaignAfterCall(supabase: AdminClient, attempt: FinishedAttempt, sender: ConnectedSender): Promise<CampaignOutcome> {
  const { data: lead } = await supabase.from("leads").select("id, name, phone, ai_employee_id").eq("id", attempt.lead_id).maybeSingle();
  if (!lead) return skip("lead not found");
  const { settings, agentName, businessName } = await loadSettings(supabase, attempt.business_id, lead.ai_employee_id);
  const campaign = settings.campaign;
  if (!settings.enabled) return skip("WhatsApp is off for this AI employee");
  if (!campaign) return skip("the WhatsApp template isn't set up");

  const request = readWhatsAppRequest(attempt.whatsapp_request) ?? { items: [], phone: null };
  const toEveryone = campaign.afterCallTo === "everyone";
  if (!campaign.afterCall || (!toEveryone && !attempt.whatsapp_requested)) return skip(NOT_ASKED);
  if (toEveryone && attempt.status !== "connected") return skip(NOT_ASKED);

  const to = request.phone ?? toE164(lead.phone);
  if (!to) return skip("no phone number to send to");
  return sendCampaign(supabase, sender, campaign, {
    businessId: attempt.business_id,
    context: { customerName: lead.name, customerPhone: to, businessName, agentName, askedFor: request.items },
    leadId: lead.id,
    callAttemptId: attempt.id,
  });
}

/** The tool's answer to the agent: what happened, and what to tell the caller. */
export type DuringCallReply = { sent: boolean; say: string };

/**
 * The agent's send_whatsapp tool, mid-call. `to` is the number the caller gave for WhatsApp, else
 * the number on the call; the call itself is found by its Cartesia id when the platform placed it.
 * A call sends once, to one number: the model only says what the caller asked, so asking for
 * another number, and another, must not send to each.
 */
export async function sendCampaignDuringCall(
  supabase: AdminClient,
  owner: AgentOwner,
  call: { callId: string; to: string | null; askedFor: string[] }
): Promise<DuringCallReply> {
  const later = "Tell the caller the team will send it on WhatsApp after the call. Do not call this tool again.";
  // Cartesia and our engine always fill the call's id; without it nothing holds the call to one send.
  if (!call.callId) return { sent: false, say: `It can't be sent during this call. ${later}` };
  const [sender, { settings, agentName, businessName }, { data: attempt }, published, { data: testCall }] = await Promise.all([
    loadBusinessSender(supabase, owner.businessId),
    loadSettings(supabase, owner.businessId, owner.employeeId),
    supabase.from("call_attempts").select("id, lead_id").eq("attempt_id", call.callId).maybeSingle(),
    // The agent only carries the tool while its switch is on; this holds if it's called anyway.
    publishedActions(supabase, owner.employeeId).catch((err: Error) => {
      console.warn(`[WhatsApp] Couldn't read ${owner.employeeId}'s published switches: ${err.message}`);
      return null;
    }),
    // A Studio test call on our engine (engine/test-call.ts), which runs the draft it was placed with.
    supabase
      .from("studio_test_calls")
      .select("engine_draft")
      .eq("provider_call_id", call.callId)
      .eq("ai_employee_id", owner.employeeId)
      .maybeSingle(),
  ]);
  const actions = testCall?.engine_draft ? sanitizeAgentConfig(testCall.engine_draft).actions : published;
  const campaign = settings.campaign;
  if (!sender || !sendsOwnTemplate(sender) || !settings.enabled || !campaign?.duringCall || !whatsappDuringCallOn(actions)) {
    return { sent: false, say: `Sending WhatsApp during the call is switched off. ${later}` };
  }
  if (!call.to) {
    return { sent: false, say: "There is no phone number to send to. Ask for their WhatsApp number, repeat it back, and call this tool again with it as phone." };
  }

  const { data: lead } = attempt
    ? await supabase.from("leads").select("id, name").eq("id", attempt.lead_id).maybeSingle()
    : { data: null };
  const outcome = await sendCampaign(supabase, sender, campaign, {
    businessId: owner.businessId,
    context: { customerName: lead?.name ?? null, customerPhone: call.to, businessName, agentName, askedFor: call.askedFor },
    leadId: lead?.id ?? null,
    callAttemptId: attempt?.id ?? null,
    callId: call.callId,
    test: Boolean(testCall),
  });
  if (outcome.sent) {
    return { sent: true, say: `Sent to the number ending ${call.to.slice(-4)}. Tell the caller it is on its way to their WhatsApp. Do not send it again.` };
  }
  if (outcome.reason === SENT_THIS_CALL) {
    return { sent: false, say: "It was already sent once on this call, and it can only go to one number per call. Tell the caller that. Do not call this tool again." };
  }
  if (outcome.reason.startsWith("already sent")) return { sent: false, say: "It was already sent to this caller. Do not send it again." };
  console.warn(`[WhatsApp] Not sent during call ${call.callId}: ${outcome.reason}`);
  return { sent: false, say: `It could not be sent right now. ${later}` };
}

/**
 * The owner's test from the setup form: the campaign as it is in the form, to their own number,
 * with sample values, with the key or token in the form or else the saved one. Nothing is logged,
 * since no customer is involved.
 */
export async function sendCampaignTest(
  supabase: AdminClient,
  businessId: string,
  sender: CampaignSender,
  campaign: WhatsAppCampaign,
  to: string
): Promise<SendResult> {
  const [{ data: business }, { data: employee }] = await Promise.all([
    supabase.from("businesses").select("name").eq("id", businessId).maybeSingle(),
    supabase.from("ai_employees").select("name").eq("business_id", businessId).order("created_at").limit(1).maybeSingle(),
  ]);
  const header = await headerMedia(supabase, businessId, campaign, []);
  if ("error" in header) {
    return { ok: false, error: `Can't send the test: ${header.error}. Add one under Photos & brochures, or set the header to none.`, code: null };
  }
  const context: CampaignContext = {
    customerName: "Ravi",
    customerPhone: to,
    businessName: business?.name ?? "",
    agentName: employee?.name ?? "",
    askedFor: ["photos"],
  };
  return sendTemplate(sender, campaign, { to, userName: "Test", params: campaignParams(campaign, context), media: header.media });
}
