import { graphVersion } from "@/lib/meta/graph";
import type { ExampleMedia, TemplateDefinition, TemplateState, WhatsAppOnboarding } from "@/lib/whatsapp/provider";
import type { WhatsAppTemplate } from "@/lib/database.types";

/**
 * Connecting a business's own number through Meta's Embedded Signup (v4: the flow is chosen by
 * the configuration in the Meta app, so nothing here names a version). Every call is made from
 * the server with the business's own token, never from the browser.
 */

const TIMEOUT_MS = 15_000;

class MetaError extends Error {
  constructor(
    message: string,
    readonly code: number | null
  ) {
    super(message);
  }
}

type CallOptions = {
  method?: "GET" | "POST" | "DELETE";
  token?: string;
  query?: Record<string, string>;
  json?: unknown;
  body?: BodyInit;
  headers?: Record<string, string>;
};

async function call<T>(path: string, options: CallOptions = {}): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${graphVersion()}/${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);
  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? "GET",
      headers: {
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      body: options.json !== undefined ? JSON.stringify(options.json) : options.body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new MetaError(`Could not reach Meta: ${(err as Error).message}`, null);
  }
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: { message?: string; error_user_msg?: string; code?: number; error_data?: { details?: string } } })
    | null;
  if (!res.ok || !data || data.error) {
    const error = data?.error;
    const message = error?.error_user_msg || error?.error_data?.details || error?.message || `Meta answered ${res.status}`;
    throw new MetaError(message.slice(0, 500), typeof error?.code === "number" ? error.code : null);
  }
  return data;
}

function appCredentials(): { appId: string; appSecret: string } {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appId || !appSecret) throw new Error("META_APP_ID and META_APP_SECRET must be set");
  return { appId, appSecret };
}

/**
 * Meta reviews a template with an example of its header file, given as a handle from its
 * Resumable Upload API. The guide asks for a user token; the business's own token is tried
 * first, then the platform's (WHATSAPP_ACCESS_TOKEN), whose business owns the app.
 */
function uploadExample(accessToken: string, media: ExampleMedia): Promise<string> {
  // Every language of a template shares one example file, so it is uploaded once.
  const cached = handles.get(media);
  if (cached) return cached;
  const handle = uploadExampleFile(accessToken, media);
  handles.set(media, handle);
  handle.catch(() => handles.delete(media));
  return handle;
}

const handles = new WeakMap<ExampleMedia, Promise<string>>();

async function uploadExampleFile(accessToken: string, media: ExampleMedia): Promise<string> {
  const { appId } = appCredentials();
  const tokens = [accessToken, process.env.WHATSAPP_ACCESS_TOKEN?.trim()].filter((t): t is string => Boolean(t));
  let lastError: unknown = null;
  for (const token of [...new Set(tokens)]) {
    try {
      const session = await call<{ id: string }>(`${appId}/uploads`, {
        method: "POST",
        query: { file_name: media.fileName, file_length: String(media.bytes.length), file_type: media.mimeType, access_token: token },
      });
      const uploaded = await call<{ h: string }>(session.id, {
        method: "POST",
        headers: { Authorization: `OAuth ${token}`, file_offset: "0" },
        body: new Uint8Array(media.bytes),
      });
      return uploaded.h;
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(`Could not upload the template's example file: ${(lastError as Error)?.message ?? "no token"}`);
}

const TEMPLATE_STATUS: Record<string, WhatsAppTemplate["status"]> = {
  APPROVED: "approved",
  REJECTED: "rejected",
  PAUSED: "paused",
  DISABLED: "disabled",
  DELETED: "disabled",
  PENDING_DELETION: "disabled",
  ARCHIVED: "disabled",
};

export const metaOnboarding: WhatsAppOnboarding = {
  async exchangeSignupCode(code) {
    const { appId, appSecret } = appCredentials();
    const data = await call<{ access_token?: string }>("oauth/access_token", {
      query: { client_id: appId, client_secret: appSecret, code },
    });
    if (!data.access_token) throw new Error("Meta returned no token for this signup");
    return data.access_token;
  },

  async phoneNumberIds(accessToken, wabaId) {
    const data = await call<{ data?: { id?: string }[] }>(`${encodeURIComponent(wabaId)}/phone_numbers`, {
      token: accessToken,
      query: { fields: "id" },
    });
    return (data.data ?? []).map((n) => n.id).filter((id): id is string => Boolean(id));
  },

  async subscribeToWebhooks(accessToken, wabaId) {
    await call(`${encodeURIComponent(wabaId)}/subscribed_apps`, { method: "POST", token: accessToken });
  },

  async unsubscribeFromWebhooks(accessToken, wabaId) {
    await call(`${encodeURIComponent(wabaId)}/subscribed_apps`, { method: "DELETE", token: accessToken });
  },

  async registerNumber(accessToken, phoneNumberId, pin) {
    await call(`${encodeURIComponent(phoneNumberId)}/register`, {
      method: "POST",
      token: accessToken,
      json: { messaging_product: "whatsapp", pin },
    });
  },

  async requestAppSync(accessToken, phoneNumberId, what) {
    await call(`${encodeURIComponent(phoneNumberId)}/smb_app_data`, {
      method: "POST",
      token: accessToken,
      json: { messaging_product: "whatsapp", sync_type: what === "contacts" ? "smb_app_state_sync" : "history" },
    });
  },

  async submitTemplate(accessToken, wabaId, template: TemplateDefinition) {
    const handle = await uploadExample(accessToken, template.header.example);
    try {
      await call(`${encodeURIComponent(wabaId)}/message_templates`, {
        method: "POST",
        token: accessToken,
        json: {
          name: template.name,
          language: template.language,
          category: template.category.toUpperCase(),
          components: [
            { type: "HEADER", format: template.header.kind.toUpperCase(), example: { header_handle: [handle] } },
            { type: "BODY", text: template.body, example: { body_text: [template.bodyExample] } },
            ...(template.quickReplies.length
              ? [{ type: "BUTTONS", buttons: template.quickReplies.map((text) => ({ type: "QUICK_REPLY", text })) }]
              : []),
          ],
        },
      });
    } catch (err) {
      if (/already exists/i.test((err as Error).message)) return;
      throw err;
    }
  },

  async listTemplates(accessToken, wabaId, names) {
    const found: TemplateState[] = [];
    for (const name of names) {
      const data = await call<{
        data?: { id?: string; name?: string; language?: string; status?: string; category?: string; rejected_reason?: string }[];
      }>(`${encodeURIComponent(wabaId)}/message_templates`, {
        token: accessToken,
        query: { name, fields: "id,name,language,status,category,rejected_reason", limit: "50" },
      });
      for (const t of data.data ?? []) {
        if (t.name !== name || !t.id || !t.language) continue;
        found.push({
          id: t.id,
          name: t.name,
          language: t.language,
          category: t.category?.toLowerCase() ?? null,
          status: TEMPLATE_STATUS[String(t.status).toUpperCase()] ?? "pending",
          rejectedReason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null,
        });
      }
    }
    return found;
  },
};
