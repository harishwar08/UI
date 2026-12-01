import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json, WhatsAppMessageStatus, WhatsAppProviderId, WhatsAppWebhookEvent } from "@/lib/database.types";
import { conversationFor } from "@/lib/whatsapp/conversations";
import { storeInboundFile } from "@/lib/whatsapp/files";
import { getWhatsAppProvider } from "@/lib/whatsapp/index";
import type {
  EchoMessage,
  HistoryMessage,
  InboundMessage,
  IncomingMedia,
  RawWebhookChange,
  StatusUpdate,
  WebhookChange,
} from "@/lib/whatsapp/provider";
import { findSenderByNumber, type ConnectedSender } from "@/lib/whatsapp/senders";
import { sendWaitingFiles } from "@/lib/whatsapp/send-call-followup";

type AdminClient = SupabaseClient<Database>;
// provider is missing on rows read before the phase 29 migration: those are all Meta's.
type StoredEvent = Pick<WhatsAppWebhookEvent, "id" | "waba_id" | "phone_number_id" | "field" | "payload"> & {
  provider?: WhatsAppProviderId;
};
type Outcome = { status: "processed" | "unrouted" | "ignored"; businessId?: string | null };

const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Saves each change as received, before any of it is handled, so nothing the provider sent is lost. */
export async function storeWebhookChanges(
  supabase: AdminClient,
  changes: RawWebhookChange[],
  provider: WhatsAppProviderId = "meta"
): Promise<StoredEvent[]> {
  if (!changes.length) return [];
  const { data, error } = await supabase
    .from("whatsapp_webhook_events")
    .insert(
      changes.map((change) => ({
        waba_id: change.wabaId,
        phone_number_id: change.phoneNumberId,
        field: change.field,
        payload: change.value as Json,
        // Meta's is the column's default, so Meta's webhooks still save before the phase 29 migration.
        ...(provider === "meta" ? {} : { provider }),
      }))
    )
    .select("id, waba_id, phone_number_id, field, payload");
  if (error) throw new Error(`Could not save the WhatsApp webhook: ${error.message}`);
  return (data ?? []).map((event) => ({ ...event, provider }));
}

/** Handles one saved event and records how it went. Safe to run again on the same event. */
export async function processWebhookEvent(supabase: AdminClient, event: StoredEvent): Promise<void> {
  const change = getWhatsAppProvider(event.provider ?? "meta").parseChange({
    wabaId: event.waba_id,
    phoneNumberId: event.phone_number_id,
    field: event.field,
    value: event.payload,
  });
  let update: Partial<WhatsAppWebhookEvent>;
  try {
    const outcome = await handleChange(supabase, event, change);
    if (outcome.status === "unrouted") console.warn(`[WhatsApp] No business has number ${event.phone_number_id} (event ${event.id})`);
    update = { status: outcome.status, business_id: outcome.businessId ?? null, error: null };
  } catch (err) {
    console.error(`[WhatsApp] Event ${event.id} failed:`, err);
    update = { status: "failed", error: (err as Error).message.slice(0, 1000) };
  }
  await supabase
    .from("whatsapp_webhook_events")
    .update({ ...update, processed_at: new Date().toISOString() })
    .eq("id", event.id);
}

async function handleChange(supabase: AdminClient, event: StoredEvent, change: WebhookChange): Promise<Outcome> {
  if (change.field === "other") return { status: "ignored" };

  if (
    change.field === "messages" ||
    change.field === "smb_message_echoes" ||
    change.field === "history" ||
    change.field === "smb_app_state_sync"
  ) {
    // Routed by the number the event is about, and only to the business that owns it. Never guessed.
    const sender = event.phone_number_id
      ? await findSenderByNumber(supabase, event.phone_number_id, event.waba_id, event.provider ?? "meta")
      : null;
    if (!sender) return { status: "unrouted" };
    if (change.field === "messages") {
      for (const message of change.messages) await handleInbound(supabase, sender, message);
      for (const status of change.statuses) await handleStatus(supabase, sender, status);
    } else if (change.field === "smb_message_echoes") {
      for (const echo of change.echoes) await handleEcho(supabase, sender, echo);
    } else if (change.field === "history") {
      await handleHistory(supabase, sender, change);
    } else {
      await handleContacts(supabase, sender, change.contacts);
    }
    return { status: "processed", businessId: sender.business_id };
  }

  if (!event.waba_id) return { status: "unrouted" };
  const { data: senders } = await supabase.from("whatsapp_senders").select("*").eq("waba_id", event.waba_id);
  const onlyBusiness = senders?.length === 1 ? senders[0].business_id : null;

  if (change.field === "message_template_status_update") {
    if (!change.status || !change.name || !change.language) return { status: "ignored" };
    const { error } = await supabase.from("whatsapp_templates").upsert(
      {
        waba_id: event.waba_id,
        business_id: onlyBusiness,
        name: change.name,
        language: change.language,
        meta_template_id: change.templateId || null,
        status: change.status,
        rejected_reason: change.status === "rejected" ? change.reason : null,
      },
      { onConflict: "waba_id,name,language" }
    );
    if (error) throw new Error(error.message);
    if (change.status !== "approved") {
      console.warn(`[WhatsApp] Template ${change.name} (${change.language}) is now ${change.status}${change.reason ? `: ${change.reason}` : ""}`);
    }
    return { status: "processed", businessId: onlyBusiness };
  }

  if (!senders?.length) return { status: "unrouted" };

  if (change.field === "phone_number_quality_update") {
    const digits = (change.displayPhone ?? "").replace(/\D/g, "");
    const sender = senders.find((s) => (s.display_phone ?? "").replace(/\D/g, "") === digits) ?? (senders.length === 1 ? senders[0] : null);
    if (!sender) return { status: "unrouted" };
    await supabase
      .from("whatsapp_senders")
      .update({ messaging_limit: change.messagingLimit ?? sender.messaging_limit, quality_rating: change.event ?? sender.quality_rating })
      .eq("id", sender.id);
    if (change.event === "FLAGGED" || change.event === "DOWNGRADE") {
      console.warn(`[WhatsApp] Number ${sender.display_phone} was ${change.event.toLowerCase()} by Meta`);
    }
    return { status: "processed", businessId: sender.business_id };
  }

  // account_update: the whole WhatsApp account, so every number on it.
  if (change.banned || change.restricted) {
    await supabase
      .from("whatsapp_senders")
      .update({ status: change.banned ? "banned" : "restricted" })
      .eq("waba_id", event.waba_id);
    console.warn(`[WhatsApp] Account ${event.waba_id} was ${change.banned ? "banned" : "restricted"} (${change.event})`);
  }
  return { status: "processed", businessId: onlyBusiness };
}

// ---------------------------------------------------------------- messages

const STOP_WORDS = new Set(["STOP", "STOP ALL", "UNSUBSCRIBE", "OPT OUT", "OPTOUT"]);

/** Whether a message asks the business never to message again. */
export function isStopRequest(text: string | null): boolean {
  return STOP_WORDS.has((text ?? "").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim().toUpperCase());
}

async function keepFile(supabase: AdminClient, sender: ConnectedSender, rowId: string, messageId: string, media: IncomingMedia | null) {
  if (!media) return;
  const file = await getWhatsAppProvider(sender.provider).fetchMedia(sender.credentials, media.id);
  const path = file ? await storeInboundFile(supabase, sender.business_id, messageId, file) : null;
  if (path) await supabase.from("whatsapp_messages").update({ media_storage_path: path }).eq("id", rowId);
}

async function handleInbound(supabase: AdminClient, sender: ConnectedSender, message: InboundMessage) {
  const conversation = await conversationFor(supabase, sender.business_id, message.from, { customerName: message.profileName });
  const { data: row, error } = await supabase
    .from("whatsapp_messages")
    .insert({
      business_id: sender.business_id,
      conversation_id: conversation.id,
      lead_id: conversation.lead_id,
      direction: "in",
      source: "customer",
      kind: message.kind,
      body: message.text,
      media_mime_type: message.media?.mimeType ?? null,
      provider_message_id: message.id,
      status: "received",
      sent_at: message.at,
    })
    .select("id")
    .single();
  // 23505: Meta delivered this message before, and it was handled then.
  if (error?.code === "23505") return;
  if (error || !row) throw new Error(`Could not save message ${message.id}: ${error?.message}`);

  const at = Date.parse(message.at);
  const latest = (value: string | null) => (value && Date.parse(value) > at ? value : message.at);
  const stop = isStopRequest(message.text);
  await supabase
    .from("whatsapp_conversations")
    .update({
      last_message_at: latest(conversation.last_message_at),
      last_inbound_at: latest(conversation.last_inbound_at),
      window_expires_at: new Date(Date.parse(latest(conversation.last_inbound_at)) + WINDOW_MS).toISOString(),
      ...(stop ? { opted_out_at: new Date().toISOString() } : {}),
    })
    .eq("id", conversation.id);
  if (stop) {
    // Whatever was still waiting to go stays unsent.
    await supabase
      .from("whatsapp_messages")
      .update({ status: "failed", error: "Not sent: the customer replied STOP" })
      .eq("conversation_id", conversation.id)
      .eq("status", "waiting");
    return;
  }

  await keepFile(supabase, sender, row.id, message.id, message.media);
  // A tap on "Send more photos", or any reply, opens the window: send the rest of the follow-up.
  if (!conversation.opted_out_at) await sendWaitingFiles(supabase, sender, conversation.id, message.from);
}

// Each status can only follow these. Statuses arrive out of order, so a late "delivered" never
// undoes "read"; "failed" always wins.
export const STATUS_FOLLOWS: Record<StatusUpdate["status"], WhatsAppMessageStatus[]> = {
  sent: ["queued"],
  delivered: ["queued", "sent"],
  read: ["queued", "sent", "delivered"],
  failed: ["queued", "sent", "delivered", "read"],
};

async function handleStatus(supabase: AdminClient, sender: ConnectedSender, update: StatusUpdate) {
  const patch: Database["public"]["Tables"]["whatsapp_messages"]["Update"] = { status: update.status };
  if (update.status === "sent") patch.sent_at = update.at;
  if (update.status === "delivered") patch.delivered_at = update.at;
  if (update.status === "read") patch.read_at = update.at;
  if (update.status === "failed") {
    patch.error = update.error ?? "WhatsApp could not deliver this message";
    patch.error_code = update.errorCode;
  }
  const { data: changed, error } = await supabase
    .from("whatsapp_messages")
    .update(patch)
    .eq("business_id", sender.business_id)
    .eq("provider_message_id", update.messageId)
    .in("status", STATUS_FOLLOWS[update.status])
    .select("call_attempt_id, kind, source");
  if (error) throw new Error(`Could not update message ${update.messageId}: ${error.message}`);

  // A follow-up whose first message never arrived can't be answered, so the rest will never go.
  const opener = changed?.find((m) => m.source === "agent" && m.kind === "template" && m.call_attempt_id);
  if (update.status === "failed" && opener) {
    await supabase
      .from("whatsapp_messages")
      .update({ status: "failed", error: "Not sent: the first message failed" })
      .eq("call_attempt_id", opener.call_attempt_id!)
      .eq("source", "agent")
      .eq("status", "waiting");
  }
}

/** A message the owner sent from the WhatsApp Business app on their phone. */
async function handleEcho(supabase: AdminClient, sender: ConnectedSender, echo: EchoMessage) {
  const conversation = await conversationFor(supabase, sender.business_id, echo.to);
  const { data: row, error } = await supabase
    .from("whatsapp_messages")
    .insert({
      business_id: sender.business_id,
      conversation_id: conversation.id,
      lead_id: conversation.lead_id,
      direction: "out",
      source: "business_app",
      kind: echo.kind,
      body: echo.text,
      media_mime_type: echo.media?.mimeType ?? null,
      provider_message_id: echo.id,
      status: "sent",
      sent_at: echo.at,
    })
    .select("id")
    .single();
  if (error?.code === "23505") return;
  if (error || !row) throw new Error(`Could not save echo ${echo.id}: ${error?.message}`);

  if (!conversation.last_message_at || Date.parse(conversation.last_message_at) < Date.parse(echo.at)) {
    await supabase.from("whatsapp_conversations").update({ last_message_at: echo.at }).eq("id", conversation.id);
  }
  await keepFile(supabase, sender, row.id, echo.id, echo.media);
}

// ---------------------------------------------------------------- WhatsApp Business app numbers

/**
 * Past chats of a number moved from the WhatsApp Business app, arriving in chunks after signup.
 * Each lands in its customer's conversation as "Earlier chat"; a chunk Meta sends again is
 * skipped by the unique message id. Files in old chats are not downloaded.
 */
async function handleHistory(
  supabase: AdminClient,
  sender: ConnectedSender,
  change: Extract<WebhookChange, { field: "history" }>
) {
  if (change.declined) {
    await supabase.from("whatsapp_senders").update({ history_sync_status: "declined" }).eq("id", sender.id);
    return;
  }

  const byCustomer = new Map<string, HistoryMessage[]>();
  for (const message of change.messages) {
    byCustomer.set(message.customer, [...(byCustomer.get(message.customer) ?? []), message]);
  }
  const latest = (current: string | null, list: HistoryMessage[]) =>
    list.reduce<string | null>((max, m) => (!max || Date.parse(m.at) > Date.parse(max) ? m.at : max), current);

  for (const [customer, messages] of byCustomer) {
    const conversation = await conversationFor(supabase, sender.business_id, customer);
    const { error } = await supabase.from("whatsapp_messages").upsert(
      messages.map((m) => ({
        business_id: sender.business_id,
        conversation_id: conversation.id,
        lead_id: conversation.lead_id,
        direction: m.direction,
        source: "history" as const,
        kind: m.kind,
        body: m.text,
        provider_message_id: m.id,
        status: m.direction === "in" ? ("received" as const) : (m.status ?? "sent"),
        sent_at: m.at,
      })),
      { onConflict: "business_id,provider_message_id", ignoreDuplicates: true }
    );
    if (error) throw new Error(`Could not save past chats: ${error.message}`);

    const lastInbound = latest(conversation.last_inbound_at, messages.filter((m) => m.direction === "in"));
    await supabase
      .from("whatsapp_conversations")
      .update({
        last_message_at: latest(conversation.last_message_at, messages),
        last_inbound_at: lastInbound,
        window_expires_at: lastInbound ? new Date(Date.parse(lastInbound) + WINDOW_MS).toISOString() : conversation.window_expires_at,
      })
      .eq("id", conversation.id);
  }

  if (change.progress !== null) {
    const progress = Math.max(change.progress, sender.history_sync_progress ?? 0);
    await supabase
      .from("whatsapp_senders")
      .update({ history_sync_progress: progress, history_sync_status: progress >= 100 ? "done" : "importing" })
      .eq("id", sender.id);
  }
}

/** The owner's phone contacts: their names label conversations that have none yet. */
async function handleContacts(
  supabase: AdminClient,
  sender: ConnectedSender,
  contacts: Extract<WebhookChange, { field: "smb_app_state_sync" }>["contacts"]
) {
  for (const contact of contacts) {
    if (contact.removed || !contact.name) continue;
    await supabase
      .from("whatsapp_conversations")
      .update({ customer_name: contact.name })
      .eq("business_id", sender.business_id)
      .eq("customer_phone", contact.phone)
      .is("customer_name", null);
  }
}
