import { graphVersion, signatureMatches } from "@/lib/meta/graph";
import type { WhatsAppMessage, WhatsAppTemplate } from "@/lib/database.types";
import type {
  EchoMessage,
  HistoryMessage,
  InboundMessage,
  IncomingMedia,
  NumberInfo,
  OutgoingMedia,
  OutgoingTemplate,
  RawWebhookChange,
  SendResult,
  StatusUpdate,
  WebhookChange,
  WhatsAppCredentials,
  WhatsAppProvider,
} from "@/lib/whatsapp/provider";

/**
 * Meta's WhatsApp Cloud API, called with fetch like the lead-ads client in meta/graph.ts.
 * Every call uses the sending number's own token; webhooks are signed with the app secret
 * (META_APP_SECRET), which is the same for every business since they all connect through one
 * Meta app.
 */

const TIMEOUT_MS = 10_000;
const MEDIA_TIMEOUT_MS = 30_000;

type GraphErrorBody = {
  error?: { message?: string; code?: number; error_data?: { details?: string } };
};

function graphUrl(path: string): string {
  return `https://graph.facebook.com/${graphVersion()}/${path}`;
}

function errorOf(body: GraphErrorBody | null, status: number): { error: string; code: number | null } {
  const details = body?.error?.error_data?.details;
  const message = body?.error?.message;
  return {
    error: (details && message ? `${message}: ${details}` : details || message || `WhatsApp API error ${status}`).slice(0, 500),
    code: typeof body?.error?.code === "number" ? body.error.code : null,
  };
}

/** Meta takes the number as digits only. */
const digits = (e164: string) => e164.replace(/\D/g, "");

async function postMessage(credentials: WhatsAppCredentials, payload: Record<string, unknown>): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch(graphUrl(`${encodeURIComponent(credentials.phoneNumberId)}/messages`), {
      method: "POST",
      headers: { Authorization: `Bearer ${credentials.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    return { ok: false, error: `Could not reach WhatsApp: ${(err as Error).message}`, code: null };
  }
  const body = (await res.json().catch(() => null)) as (GraphErrorBody & { messages?: { id?: string }[] }) | null;
  const messageId = body?.messages?.[0]?.id;
  if (res.ok && messageId) return { ok: true, messageId };
  return { ok: false, ...errorOf(body, res.status) };
}

function mediaObject(media: OutgoingMedia): Record<string, string> {
  const object: Record<string, string> = { link: media.link };
  // WhatsApp shows no caption on a template header, so only free-form media carries one.
  if (media.caption) object.caption = media.caption;
  if (media.kind === "document" && media.filename) object.filename = media.filename;
  return object;
}

/** Text for a template parameter: Meta refuses newlines, tabs and runs of spaces. */
function paramText(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 200) || "-";
}

// The message bodies, in the Cloud API's shape. AiSensy's API takes the same bodies (aisensy.ts).

export function templateMessage(to: string, template: OutgoingTemplate): Record<string, unknown> {
  const components: Record<string, unknown>[] = [];
  if (template.header) {
    const { kind } = template.header;
    components.push({ type: "header", parameters: [{ type: kind, [kind]: mediaObject({ ...template.header, caption: undefined }) }] });
  }
  if (template.bodyParams.length) {
    components.push({ type: "body", parameters: template.bodyParams.map((text) => ({ type: "text", text: paramText(text) })) });
  }
  template.quickReplyPayloads?.forEach((payload, index) => {
    components.push({ type: "button", sub_type: "quick_reply", index: String(index), parameters: [{ type: "payload", payload }] });
  });
  return { to: digits(to), type: "template", template: { name: template.name, language: { code: template.language }, components } };
}

export function mediaMessage(to: string, media: OutgoingMedia): Record<string, unknown> {
  return { to: digits(to), type: media.kind, [media.kind]: mediaObject(media) };
}

// ---------------------------------------------------------------- webhooks

type MetaMedia = { id?: string; mime_type?: string; caption?: string; filename?: string };
type MetaMessage = {
  id?: string;
  from?: string;
  to?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: { type?: string; button_reply?: { id?: string; title?: string }; list_reply?: { id?: string; title?: string } };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  image?: MetaMedia;
  document?: MetaMedia;
  video?: MetaMedia;
  audio?: MetaMedia;
  sticker?: MetaMedia;
};
type MetaStatus = {
  id?: string;
  status?: string;
  timestamp?: string;
  recipient_id?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
};

/** The value of one webhook change: whichever of these its field carries. */
type ChangeValue = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: MetaMessage[];
  statuses?: MetaStatus[];
  message_echoes?: MetaMessage[];
  event?: string;
  message_template_id?: string | number;
  message_template_name?: string;
  message_template_language?: string;
  reason?: string | null;
  display_phone_number?: string;
  current_limit?: string;
  ban_info?: { waba_ban_state?: string | string[] };
  restriction_info?: unknown[];
  history?: {
    metadata?: { phase?: number; chunk_order?: number; progress?: number };
    threads?: { id?: string; messages?: (MetaMessage & { history_context?: { status?: string } })[] }[];
    errors?: { code?: number }[];
  }[];
  errors?: { code?: number }[];
  state_sync?: { type?: string; action?: string; contact?: { full_name?: string; first_name?: string; phone_number?: string } }[];
};

// Meta's code when the owner chose not to share their past chats.
const HISTORY_DECLINED = 2593109;
const HISTORY_STATUS: Record<string, HistoryMessage["status"]> = {
  SENT: "sent",
  DELIVERED: "delivered",
  READ: "read",
  PLAYED: "read",
  ERROR: "failed",
};

const MEDIA_KINDS = ["image", "document", "video", "audio", "sticker"] as const;

function isoFromUnix(timestamp: string | undefined): string {
  const seconds = Number(timestamp);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
}

const e164 = (waId: string | undefined) => (waId ? `+${digits(waId)}` : "");

function readContent(message: MetaMessage): {
  kind: WhatsAppMessage["kind"];
  text: string | null;
  buttonPayload: string | null;
  media: IncomingMedia | null;
} {
  const type = message.type ?? "";
  if (type === "text") return { kind: "text", text: message.text?.body ?? "", buttonPayload: null, media: null };
  if (type === "button") {
    return { kind: "button", text: message.button?.text ?? null, buttonPayload: message.button?.payload ?? null, media: null };
  }
  if (type === "interactive") {
    const reply = message.interactive?.button_reply ?? message.interactive?.list_reply;
    return { kind: "button", text: reply?.title ?? null, buttonPayload: reply?.id ?? null, media: null };
  }
  if (type === "location") {
    const at = message.location;
    const place = [at?.name, at?.address].filter(Boolean).join(", ");
    const text = place || (at?.latitude !== undefined ? `${at.latitude}, ${at.longitude}` : null);
    return { kind: "location", text, buttonPayload: null, media: null };
  }
  const mediaKind = MEDIA_KINDS.find((kind) => kind === type);
  if (mediaKind) {
    const media = message[mediaKind];
    return {
      kind: mediaKind,
      text: media?.caption ?? null,
      buttonPayload: null,
      media: media?.id
        ? { id: media.id, mimeType: media.mime_type ?? null, caption: media.caption ?? null, filename: media.filename ?? null }
        : null,
    };
  }
  return { kind: "other", text: type ? `[${type}]` : null, buttonPayload: null, media: null };
}

function parseInbound(value: ChangeValue): InboundMessage[] {
  const names = new Map<string, string>();
  for (const contact of value.contacts ?? []) {
    if (contact.wa_id && contact.profile?.name) names.set(digits(contact.wa_id), contact.profile.name);
  }
  return (value.messages ?? [])
    .filter((m) => m.id && m.from)
    .map((m) => ({
      id: m.id!,
      from: e164(m.from),
      profileName: names.get(digits(m.from!)) ?? null,
      at: isoFromUnix(m.timestamp),
      ...readContent(m),
    }));
}

const STATUSES = new Set(["sent", "delivered", "read", "failed"]);

function parseStatuses(value: ChangeValue): StatusUpdate[] {
  return (value.statuses ?? [])
    .filter((s) => s.id && STATUSES.has(s.status ?? ""))
    .map((s) => {
      const error = s.errors?.[0];
      const text = error ? [error.title || error.message, error.error_data?.details].filter(Boolean).join(": ") : null;
      return {
        messageId: s.id!,
        recipient: e164(s.recipient_id),
        status: s.status as StatusUpdate["status"],
        at: isoFromUnix(s.timestamp),
        errorCode: typeof error?.code === "number" ? error.code : null,
        error: text ? text.slice(0, 500) : null,
      };
    });
}

function parseEchoes(value: ChangeValue): EchoMessage[] {
  return (value.message_echoes ?? [])
    .filter((m) => m.id && m.to)
    .map((m) => {
      const content = readContent(m);
      return { id: m.id!, to: e164(m.to), at: isoFromUnix(m.timestamp), kind: content.kind, text: content.text, media: content.media };
    });
}

function parseHistory(value: ChangeValue): Extract<WebhookChange, { field: "history" }> {
  const chunks = value.history ?? [];
  const declined = [...(value.errors ?? []), ...chunks.flatMap((c) => c.errors ?? [])].some((e) => e.code === HISTORY_DECLINED);
  const progresses = chunks.map((c) => c.metadata?.progress).filter((p): p is number => typeof p === "number");
  const messages = chunks.flatMap((chunk) =>
    (chunk.threads ?? []).flatMap((thread) =>
      (thread.messages ?? [])
        .filter((m) => m.id && thread.id)
        .map((m): HistoryMessage => {
          const fromCustomer = digits(m.from ?? "") === digits(thread.id!);
          const content = readContent(m);
          return {
            id: m.id!,
            customer: e164(thread.id),
            direction: fromCustomer ? "in" : "out",
            at: isoFromUnix(m.timestamp),
            kind: content.kind,
            text: content.text,
            status: fromCustomer ? null : (HISTORY_STATUS[String(m.history_context?.status ?? "").toUpperCase()] ?? "sent"),
          };
        })
    )
  );
  return { field: "history", messages, progress: progresses.length ? Math.max(...progresses) : null, declined };
}

const TEMPLATE_STATUS: Record<string, WhatsAppTemplate["status"]> = {
  APPROVED: "approved",
  REJECTED: "rejected",
  PENDING: "pending",
  PAUSED: "paused",
  DISABLED: "disabled",
  REINSTATED: "approved",
};

export const metaCloud: WhatsAppProvider = {
  sendTemplate(credentials, to, template) {
    return postMessage(credentials, templateMessage(to, template));
  },

  sendMedia(credentials, to, media) {
    return postMessage(credentials, mediaMessage(to, media));
  },

  async fetchMedia(credentials, mediaId) {
    const auth = { Authorization: `Bearer ${credentials.accessToken}` };
    try {
      const info = await fetch(graphUrl(encodeURIComponent(mediaId)), { headers: auth, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const meta = (await info.json().catch(() => null)) as { url?: string; mime_type?: string } | null;
      if (!info.ok || !meta?.url) return null;
      const file = await fetch(meta.url, { headers: auth, signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS) });
      if (!file.ok) return null;
      return { bytes: await file.arrayBuffer(), mimeType: meta.mime_type || file.headers.get("content-type") || "application/octet-stream" };
    } catch {
      return null;
    }
  },

  async numberInfo(credentials): Promise<NumberInfo> {
    const url = new URL(graphUrl(encodeURIComponent(credentials.phoneNumberId)));
    url.searchParams.set("fields", "display_phone_number,verified_name,quality_rating");
    let res: Response;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${credentials.accessToken}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new Error(`Could not reach WhatsApp: ${(err as Error).message}`);
    }
    const body = (await res.json().catch(() => null)) as
      | (GraphErrorBody & { display_phone_number?: string; verified_name?: string; quality_rating?: string })
      | null;
    if (!res.ok || !body?.display_phone_number) throw new Error(errorOf(body, res.status).error);
    return {
      displayPhone: body.display_phone_number,
      verifiedName: body.verified_name ?? null,
      qualityRating: body.quality_rating ?? null,
    };
  },

  verifyWebhookSignature(rawBody, signatureHeader, appSecret) {
    return Boolean(appSecret) && signatureMatches(rawBody, signatureHeader, appSecret!);
  },

  splitWebhook(body) {
    const entries = (body as { object?: string; entry?: unknown[] } | null)?.entry;
    if ((body as { object?: string })?.object !== "whatsapp_business_account" || !Array.isArray(entries)) return [];
    return entries.flatMap((entry) => {
      const { id, changes } = (entry ?? {}) as { id?: string; changes?: { field?: string; value?: ChangeValue }[] };
      return (changes ?? [])
        .filter((change) => change.field)
        .map((change) => ({
          wabaId: id ?? null,
          phoneNumberId: change.value?.metadata?.phone_number_id ?? null,
          field: change.field!,
          value: change.value ?? {},
        }));
    });
  },

  parseChange(change: RawWebhookChange): WebhookChange {
    const value = (change.value ?? {}) as ChangeValue;
    switch (change.field) {
      case "messages":
        return { field: "messages", messages: parseInbound(value), statuses: parseStatuses(value) };
      case "smb_message_echoes":
        return { field: "smb_message_echoes", echoes: parseEchoes(value) };
      case "message_template_status_update":
        return {
          field: "message_template_status_update",
          templateId: String(value.message_template_id ?? ""),
          name: String(value.message_template_name ?? ""),
          language: String(value.message_template_language ?? ""),
          status: TEMPLATE_STATUS[String(value.event ?? "").toUpperCase()] ?? null,
          reason: value.reason && value.reason !== "NONE" ? String(value.reason) : null,
        };
      case "phone_number_quality_update":
        return {
          field: "phone_number_quality_update",
          displayPhone: value.display_phone_number ? String(value.display_phone_number) : null,
          messagingLimit: value.current_limit ? String(value.current_limit) : null,
          event: value.event ? String(value.event) : null,
        };
      case "account_update": {
        const event = value.event ? String(value.event) : null;
        const banState = [value.ban_info?.waba_ban_state ?? []].flat().join(" ").toUpperCase();
        return {
          field: "account_update",
          event,
          banned: banState.includes("DISABLE") || event === "DISABLED_UPDATE",
          restricted: Boolean(value.restriction_info?.length) || /RESTRICT/i.test(event ?? ""),
        };
      }
      case "history":
        return parseHistory(value);
      case "smb_app_state_sync":
        return {
          field: "smb_app_state_sync",
          contacts: (value.state_sync ?? [])
            .filter((s) => s.type === "contact" && s.contact?.phone_number)
            .map((s) => ({
              phone: e164(s.contact!.phone_number),
              name: s.contact!.full_name?.trim() || s.contact!.first_name?.trim() || null,
              removed: s.action === "remove",
            })),
        };
      default:
        return { field: "other", name: change.field };
    }
  },
};
