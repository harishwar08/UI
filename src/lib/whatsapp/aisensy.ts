import { randomUUID } from "crypto";

import type { SendResult } from "@/lib/whatsapp/provider";

/**
 * AiSensy's campaign API (wiki.aisensy.com, "API Reference Docs"). The business makes a template
 * in AiSensy, wraps it in an API campaign it sets Live, and gives the platform its API key; a send
 * names that campaign and fills the template's {{1}}, {{2}}… in order. It only sends: AiSensy
 * reports no delivery, replies or STOPs back through it, so those stay in AiSensy's own inbox.
 */

const CAMPAIGN_URL = "https://backend.aisensy.com/campaign/t1/api/v2";
const TIMEOUT_MS = 15_000;

export type CampaignSend = {
  campaignName: string;
  /** E.164. */
  destination: string;
  /** The contact's name in AiSensy. */
  userName: string;
  /** One per {{n}} in the template's body, in order; AiSensy rejects a different count. */
  templateParams: string[];
  /** The header's file, for a template with an image or document header. Must be a public link. */
  media?: { url: string; filename: string };
};

// AiSensy's documented errors are bare; it has answered with each of these.
type Body = { success?: unknown; message?: unknown; errorMessage?: unknown; error?: unknown; submitted_message_id?: unknown; messageId?: unknown; id?: unknown };

function errorOf(body: Body | null, raw: string, status: number): string {
  const message = [body?.message, body?.errorMessage, body?.error].find((value) => typeof value === "string" && value.trim());
  const detail = typeof message === "string" ? message : raw.trim().slice(0, 200);
  if (status === 401 || status === 403) return `AiSensy didn't accept the API key${detail ? `: ${detail}` : ""}`;
  // What owners hit by typing the template's name where the campaign's goes.
  if (/campaign does not exist/i.test(detail)) {
    return `AiSensy: ${detail.replace(/[.\s]*$/, ".")} Use the API campaign's own name, as on its page under Campaigns in AiSensy, not the template's name. It must be Live.`;
  }
  if (/template params does not match/i.test(detail)) {
    return `AiSensy: ${detail}. Add one variable for each {{1}}, {{2}}… in the template's message, in the same order, under Body variables.`;
  }
  return (detail ? `AiSensy: ${detail}` : `AiSensy answered ${status}`).slice(0, 500);
}

/** Sends a Live API campaign to one number. */
export async function sendAisensyCampaign(apiKey: string, send: CampaignSend): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch(CAMPAIGN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        apiKey,
        campaignName: send.campaignName,
        destination: send.destination,
        userName: send.userName,
        source: "AI Employee",
        templateParams: send.templateParams,
        ...(send.media ? { media: send.media } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    return { ok: false, error: `Could not reach AiSensy: ${(err as Error).message}`, code: null };
  }

  const raw = await res.text().catch(() => "");
  let body: Body | null = null;
  try {
    body = JSON.parse(raw) as Body;
  } catch {
    // A plain-text answer: only its words are kept.
  }
  if (!res.ok || body?.success === false || body?.success === "false") {
    return { ok: false, error: errorOf(body, raw, res.status), code: null };
  }
  // The id AiSensy gives its send, when it gives one; logged messages need an id of their own anyway.
  const id = [body?.submitted_message_id, body?.messageId, body?.id].find((value) => typeof value === "string" && value);
  return { ok: true, messageId: typeof id === "string" ? id : `aisensy-${randomUUID()}` };
}
