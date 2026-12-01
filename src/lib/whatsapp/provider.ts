import type { WhatsAppMessage, WhatsAppProviderId, WhatsAppTemplate } from "@/lib/database.types";

export type { WhatsAppProviderId };

/**
 * Everything the platform needs from a two-way WhatsApp provider, in our own terms: Meta's Cloud
 * API (meta-cloud.ts). Routes, the follow-up sender and the webhook handler only ever see these
 * types, so another provider means one more file, not a rewrite. AiSensy numbers only send their
 * owner's API campaign (aisensy.ts), so they share SendResult and nothing else.
 */

/**
 * Which number sends, and the secret allowed to send from it: a Meta phone number id and token,
 * or for an AiSensy number its placeholder id and the project's API key.
 */
export type WhatsAppCredentials = { phoneNumberId: string; accessToken: string };

export type OutgoingMedia = {
  kind: "image" | "document" | "video";
  /** A link the provider fetches the file from, such as a short-lived signed Storage URL. */
  link: string;
  caption?: string;
  /** The name a document shows with, e.g. "Price list.pdf". */
  filename?: string;
};

export type OutgoingTemplate = {
  name: string;
  /** The language code the template was approved in, e.g. "te" or "en". */
  language: string;
  header?: OutgoingMedia;
  bodyParams: string[];
  /** What each quick-reply button sends back when tapped, in button order. */
  quickReplyPayloads?: string[];
};

export type SendResult = { ok: true; messageId: string } | { ok: false; error: string; code: number | null };

export type NumberInfo = { displayPhone: string; verifiedName: string | null; qualityRating: string | null };

export type IncomingMedia = { id: string; mimeType: string | null; caption: string | null; filename: string | null };

/** A message a customer sent to the business's number. */
export type InboundMessage = {
  id: string;
  /** E.164. */
  from: string;
  profileName: string | null;
  /** ISO time the customer sent it. */
  at: string;
  kind: WhatsAppMessage["kind"];
  text: string | null;
  /** What a tapped quick-reply button sent back. */
  buttonPayload: string | null;
  media: IncomingMedia | null;
};

export type StatusUpdate = {
  messageId: string;
  /** E.164. */
  recipient: string;
  status: "sent" | "delivered" | "read" | "failed";
  at: string;
  errorCode: number | null;
  error: string | null;
};

/** A message the owner sent from the WhatsApp Business app on their phone (coexistence numbers). */
export type EchoMessage = {
  id: string;
  /** E.164 of the customer it went to. */
  to: string;
  at: string;
  kind: WhatsAppMessage["kind"];
  text: string | null;
  media: IncomingMedia | null;
};

/** A message from the chats a WhatsApp Business app number shared when it moved to the platform. */
export type HistoryMessage = {
  id: string;
  /** E.164 of the customer the thread is with. */
  customer: string;
  direction: "in" | "out";
  at: string;
  kind: WhatsAppMessage["kind"];
  text: string | null;
  /** The delivery state the app had for it, e.g. "read"; null for the customer's own messages. */
  status: "sent" | "delivered" | "read" | "failed" | null;
};

/** One file a business sends with a template, as Meta needs an example of it to review the template. */
export type ExampleMedia = { bytes: Buffer; mimeType: string; fileName: string };

export type TemplateDefinition = {
  name: string;
  /** e.g. "en", "te". */
  language: string;
  category: "utility" | "marketing";
  header: { kind: "image" | "document"; example: ExampleMedia };
  /** With {{1}}, {{2}}… for the values each send fills in. */
  body: string;
  bodyExample: string[];
  quickReplies: string[];
};

export type TemplateState = {
  id: string;
  name: string;
  language: string;
  category: string | null;
  status: WhatsAppTemplate["status"];
  rejectedReason: string | null;
};

/** One change from a webhook as it arrived, before any parsing: what gets stored for replay. */
export type RawWebhookChange = {
  wabaId: string | null;
  phoneNumberId: string | null;
  field: string;
  value: unknown;
};

export type WebhookChange =
  | { field: "messages"; messages: InboundMessage[]; statuses: StatusUpdate[] }
  | { field: "smb_message_echoes"; echoes: EchoMessage[] }
  | {
      field: "message_template_status_update";
      templateId: string;
      name: string;
      language: string;
      /** Null for an event that doesn't change whether the template can be sent. */
      status: WhatsAppTemplate["status"] | null;
      reason: string | null;
    }
  | { field: "phone_number_quality_update"; displayPhone: string | null; messagingLimit: string | null; event: string | null }
  | { field: "account_update"; event: string | null; banned: boolean; restricted: boolean }
  | {
      field: "history";
      messages: HistoryMessage[];
      /** 0–100, how much of the history has arrived. */
      progress: number | null;
      /** The owner chose not to share their past chats. */
      declined: boolean;
    }
  | { field: "smb_app_state_sync"; contacts: { phone: string; name: string | null; removed: boolean }[] }
  | { field: "other"; name: string };

export interface WhatsAppProvider {
  sendTemplate(credentials: WhatsAppCredentials, to: string, template: OutgoingTemplate): Promise<SendResult>;
  /** Free-form media: only delivered inside the 24 hours after the customer's last message. */
  sendMedia(credentials: WhatsAppCredentials, to: string, media: OutgoingMedia): Promise<SendResult>;
  /** A file a customer sent, or null when it can't be fetched (links expire after a while). */
  fetchMedia(credentials: WhatsAppCredentials, mediaId: string): Promise<{ bytes: ArrayBuffer; mimeType: string } | null>;
  /** The number's name and health. Throws a readable message when the number or token is wrong. */
  numberInfo(credentials: WhatsAppCredentials): Promise<NumberInfo>;
  /** False when the body was not signed with this secret, or there is no secret. */
  verifyWebhookSignature(rawBody: string, signatureHeader: string | null, secret: string | null | undefined): boolean;
  /** A webhook body split into its changes, one per number and field. */
  splitWebhook(body: unknown): RawWebhookChange[];
  parseChange(change: RawWebhookChange): WebhookChange;
}

/**
 * The follow-up templates on a number's account. The account is a Meta WhatsApp Business
 * Account, or an AiSensy project; the token is the one the number sends with.
 */
export interface WhatsAppTemplateManager {
  /** Submits a template for Meta's review. Resolves when it already exists. */
  submitTemplate(accessToken: string, accountId: string, template: TemplateDefinition): Promise<void>;
  /** The account's templates with these names, in every language, and where each stands. */
  listTemplates(accessToken: string, accountId: string, names: string[]): Promise<TemplateState[]>;
}

/**
 * Connecting a business's own number. Meta does this through Embedded Signup: the business signs
 * in to Facebook in a popup, picks or creates its WhatsApp account and number, and the page gets
 * a short-lived code the server swaps for that business's own token.
 */
export interface WhatsAppOnboarding extends WhatsAppTemplateManager {
  /** The business's token for a signup code. Codes expire within 30 seconds of the popup closing. */
  exchangeSignupCode(code: string): Promise<string>;
  /** The ids of the account's phone numbers, to check the one the signup reported, or find it when it didn't. */
  phoneNumberIds(accessToken: string, wabaId: string): Promise<string[]>;
  /** Sends the account's message and status webhooks to the platform. */
  subscribeToWebhooks(accessToken: string, wabaId: string): Promise<void>;
  unsubscribeFromWebhooks(accessToken: string, wabaId: string): Promise<void>;
  /** Puts a new number on the Cloud API, with this two-step verification PIN. */
  registerNumber(accessToken: string, phoneNumberId: string, pin: string): Promise<void>;
  /** For a number moved from the WhatsApp Business app: asks for its contacts, or its past chats, by webhook. */
  requestAppSync(accessToken: string, phoneNumberId: string, what: "contacts" | "history"): Promise<void>;
}
