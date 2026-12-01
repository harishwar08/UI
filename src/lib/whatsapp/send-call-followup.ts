import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, WhatsAppAsset } from "@/lib/database.types";
import { toE164 } from "@/lib/phone";
import { sanitizeAgentSettings } from "@/lib/voice/agent-settings";
import { conversationFor } from "@/lib/whatsapp/conversations";
import { sendLink } from "@/lib/whatsapp/files";
import { getWhatsAppProvider } from "@/lib/whatsapp/index";
import { pickFollowupAssets } from "@/lib/whatsapp/match-assets";
import type { SendResult } from "@/lib/whatsapp/provider";
import { readWhatsAppRequest } from "@/lib/whatsapp/request";
import { NOT_ASKED, sendCampaignAfterCall } from "@/lib/whatsapp/send-campaign";
import { sendsOwnTemplate } from "@/lib/whatsapp/sender-kind";
import { loadBusinessSender, type ConnectedSender } from "@/lib/whatsapp/senders";
import { sanitizeWhatsAppSettings } from "@/lib/whatsapp/settings";
import {
  FALLBACK_LANGUAGE,
  FOLLOWUP_TEMPLATES,
  greetingName,
  sendMorePayload,
  TEMPLATE_LANGUAGE_MISSING,
  templateLanguage,
} from "@/lib/whatsapp/templates";

type AdminClient = SupabaseClient<Database>;

export type FollowupOutcome = { sent: true; files: number } | { sent: false; reason: string };

const skip = (reason: string): FollowupOutcome => ({ sent: false, reason });

async function recordSend(supabase: AdminClient, rowId: string, result: SendResult) {
  await supabase
    .from("whatsapp_messages")
    .update(
      result.ok
        ? { status: "sent", provider_message_id: result.messageId, sent_at: new Date().toISOString() }
        : { status: "failed", error: result.error, error_code: result.code }
    )
    .eq("id", rowId);
}

/**
 * After a call where the caller asked for details on WhatsApp: sends the business's matching
 * files from its own number. The first goes as the approved template (the only way to start a
 * chat) with a "Send more photos" button; the rest wait as rows until the customer taps it or
 * replies, which opens the 24-hour window for free-form messages (see sendWaitingFiles).
 *
 * Every row is claimed before anything is sent, so a repeated call webhook sends nothing.
 */
export async function sendCallFollowup(supabase: AdminClient, callAttemptId: string): Promise<FollowupOutcome> {
  const { data: attempt, error } = await supabase
    .from("call_attempts")
    .select("id, lead_id, business_id, status, whatsapp_requested, whatsapp_request")
    .eq("id", callAttemptId)
    .maybeSingle();
  // An error here is a database without the phase 27 columns.
  if (error || !attempt) return skip(error ? "WhatsApp is not set up in the database yet" : "call not found");

  const sender = await loadBusinessSender(supabase, attempt.business_id);
  // AiSensy, or Meta on the owner's token, sends its owner's template, which may go to callers who didn't ask.
  if (sender && sendsOwnTemplate(sender)) return sendCampaignAfterCall(supabase, attempt, sender);
  if (!attempt.whatsapp_requested) return skip(NOT_ASKED);
  const request = readWhatsAppRequest(attempt.whatsapp_request) ?? { items: [], phone: null };

  const [{ data: lead }, { data: business }] = await Promise.all([
    supabase.from("leads").select("id, name, phone, ai_employee_id").eq("id", attempt.lead_id).maybeSingle(),
    supabase.from("businesses").select("name").eq("id", attempt.business_id).maybeSingle(),
  ]);
  if (!lead) return skip("lead not found");
  if (!sender) return skip("the business has no connected WhatsApp number");

  const { data: employee } = lead.ai_employee_id
    ? await supabase.from("ai_employees").select("agent_settings, whatsapp_settings").eq("id", lead.ai_employee_id).maybeSingle()
    : { data: null };
  const settings = sanitizeWhatsAppSettings(employee?.whatsapp_settings);
  if (!settings.enabled) return skip("WhatsApp is off for this AI employee");

  const to = request.phone ?? toE164(lead.phone);
  if (!to) return skip("no phone number to send to");

  const conversation = await conversationFor(supabase, attempt.business_id, to, { leadId: lead.id });
  if (conversation.opted_out_at) return skip("the customer replied STOP");

  const { data: assets } = await supabase.from("whatsapp_assets").select("*").eq("business_id", attempt.business_id).eq("enabled", true);
  const picked = pickFollowupAssets(assets ?? [], request.items, settings.maxFiles);
  if (!picked.length) return skip("the business has no photo or document to send");

  const [first, ...rest] = picked;
  const template = FOLLOWUP_TEMPLATES[first.kind === "document" ? "document" : "image"];
  const name = greetingName(lead.name);
  const businessName = business?.name?.trim() || "us";
  const base = {
    business_id: attempt.business_id,
    conversation_id: conversation.id,
    lead_id: lead.id,
    call_attempt_id: attempt.id,
    direction: "out",
    source: "agent",
  } as const;

  // The claim: one insert of every row. A second delivery of the call hits the unique index and stops here.
  const { data: claimed, error: claimError } = await supabase
    .from("whatsapp_messages")
    .insert([
      { ...base, kind: "template", template_name: template.name, body: template.body(name, businessName), asset_id: first.id, status: "queued" },
      ...rest.map((asset) => ({ ...base, kind: asset.kind, body: asset.caption || asset.title, asset_id: asset.id, status: "waiting" as const })),
    ])
    .select("id, status");
  if (claimError || !claimed) {
    return skip(claimError?.code === "23505" ? "already sent for this call" : `could not log the message: ${claimError?.message}`);
  }
  const templateRowId = claimed.find((row) => row.status === "queued")!.id;

  const now = new Date().toISOString();
  // The caller's request on the recorded call is the consent to message them.
  await supabase
    .from("whatsapp_conversations")
    .update({ opted_in_at: now, opt_in_call_attempt_id: attempt.id, last_message_at: now })
    .eq("id", conversation.id);

  const link = await sendLink(supabase, first.storage_path);
  const language = templateLanguage(sanitizeAgentSettings(employee?.agent_settings).startingLanguage);
  const result = link
    ? await sendTemplate(sender, to, template.name, language, first, link, [name, businessName], attempt.id)
    : ({ ok: false, error: "The file could not be read from storage", code: null } as const);
  await recordSend(supabase, templateRowId, result);

  if (!result.ok) {
    await supabase
      .from("whatsapp_messages")
      .update({ status: "failed", error: "Not sent: the first message failed" })
      .eq("call_attempt_id", attempt.id)
      .eq("source", "agent")
      .eq("status", "waiting");
    return skip(result.error);
  }

  // A customer who already wrote to the business in the last day can have the rest at once.
  const windowOpen = conversation.window_expires_at && Date.parse(conversation.window_expires_at) > Date.now();
  const more = windowOpen ? await sendWaitingFiles(supabase, sender, conversation.id, to) : 0;
  return { sent: true, files: 1 + more };
}

/** The template, in the call's language, or in English when that translation isn't approved. */
async function sendTemplate(
  sender: ConnectedSender,
  to: string,
  name: string,
  language: string,
  header: WhatsAppAsset,
  link: string,
  bodyParams: string[],
  callAttemptId: string
): Promise<SendResult> {
  const provider = getWhatsAppProvider(sender.provider);
  const send = (code: string) =>
    provider.sendTemplate(sender.credentials, to, {
      name,
      language: code,
      header: { kind: header.kind, link, filename: header.file_name ?? undefined },
      bodyParams,
      quickReplyPayloads: [sendMorePayload(callAttemptId)],
    });
  const result = await send(language);
  if (!result.ok && result.code === TEMPLATE_LANGUAGE_MISSING && language !== FALLBACK_LANGUAGE) return send(FALLBACK_LANGUAGE);
  return result;
}

/**
 * Sends the follow-up files still waiting in a conversation, once the customer has opened the
 * 24-hour window by tapping "Send more photos" or replying. Each row is claimed by moving it
 * out of waiting first, so a repeated webhook never sends a file twice. Returns how many went.
 */
export async function sendWaitingFiles(
  supabase: AdminClient,
  sender: ConnectedSender,
  conversationId: string,
  customerPhone: string
): Promise<number> {
  const { data: waiting } = await supabase
    .from("whatsapp_messages")
    .select("id, asset_id")
    .eq("conversation_id", conversationId)
    .eq("source", "agent")
    .eq("status", "waiting")
    .order("created_at");
  if (!waiting?.length) return 0;

  const assetIds = waiting.map((row) => row.asset_id).filter((id): id is string => Boolean(id));
  const { data: assets } = await supabase.from("whatsapp_assets").select("*").in("id", assetIds);
  const assetById = new Map((assets ?? []).map((asset) => [asset.id, asset]));
  const provider = getWhatsAppProvider(sender.provider);

  let sent = 0;
  for (const row of waiting) {
    const { data: mine } = await supabase
      .from("whatsapp_messages")
      .update({ status: "queued" })
      .eq("id", row.id)
      .eq("status", "waiting")
      .select("id");
    if (!mine?.length) continue;

    const asset = row.asset_id ? assetById.get(row.asset_id) : undefined;
    const link = asset?.enabled ? await sendLink(supabase, asset.storage_path) : null;
    const result: SendResult = !asset?.enabled
      ? { ok: false, error: "The file was removed before it could be sent", code: null }
      : !link
        ? { ok: false, error: "The file could not be read from storage", code: null }
        : await provider.sendMedia(sender.credentials, customerPhone, {
            kind: asset.kind,
            link,
            caption: asset.caption || asset.title,
            filename: asset.file_name ?? undefined,
          });
    await recordSend(supabase, row.id, result);
    if (result.ok) sent++;
  }

  if (sent) {
    await supabase.from("whatsapp_conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conversationId);
  }
  return sent;
}
