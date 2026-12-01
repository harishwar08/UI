import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";

const WEBHOOK_PATH = "/api/voice/cartesia/webhook";

async function cartesia(path: string, init?: { method: string; body: unknown }) {
  const res = await fetch(`${CARTESIA_API}${path}`, {
    method: init?.method ?? "GET",
    headers: cartesiaHeaders(),
    body: init ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const body = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body };
}

/**
 * The id of the account's webhook for our route, found without changing it, or null when
 * connectAgentToPlatform hasn't set one up yet. The Studio attaches it as it writes an agent.
 */
export async function platformWebhookId(): Promise<string | null> {
  const base = process.env.APP_PUBLIC_URL?.trim().replace(/\/$/, "");
  if (!base) return null;
  const list = await cartesia("/agents/webhooks");
  if (!list.ok) throw new Error(`Cartesia answered ${list.status} when listing webhooks`);
  const found = ((list.body?.data ?? []) as { id: string; url: string }[]).find((w) => w.url === `${base}${WEBHOOK_PATH}`);
  return found?.id ?? null;
}

/**
 * Makes an agent report its calls to this platform. An agent made in Cartesia's Playground
 * has no webhook, so its calls would happen but their transcripts, summaries and lead updates
 * would never arrive. Finds the account's webhook for our route (or creates it), keeps its
 * secret equal to CARTESIA_WEBHOOK_SECRET so deliveries are accepted, and attaches it.
 */
export async function connectAgentToPlatform(agentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const base = process.env.APP_PUBLIC_URL?.trim().replace(/\/$/, "");
  const secret = process.env.CARTESIA_WEBHOOK_SECRET?.trim();
  if (!base || !secret) {
    return { ok: false, error: "Set APP_PUBLIC_URL and CARTESIA_WEBHOOK_SECRET so the agent's call results can reach the platform." };
  }
  const url = `${base}${WEBHOOK_PATH}`;

  try {
    const list = await cartesia("/agents/webhooks");
    if (!list.ok) return { ok: false, error: `Cartesia answered ${list.status} when listing webhooks.` };
    const existing = ((list.body?.data ?? []) as { id: string; url: string }[]).find((w) => w.url === url);

    const webhook = existing
      ? await cartesia(`/agents/webhooks/${existing.id}`, { method: "PATCH", body: { url, secret } })
      : await cartesia("/agents/webhooks", { method: "POST", body: { url, secret, display_name: "AI Employee platform" } });
    const webhookId = existing?.id ?? (webhook.body?.id as string | undefined);
    if (!webhook.ok || !webhookId) return { ok: false, error: `Cartesia answered ${webhook.status} when setting up the webhook.` };

    const attach = await cartesia(`/agents/${encodeURIComponent(agentId)}`, { method: "PATCH", body: { webhook_id: webhookId } });
    if (attach.status === 404) return { ok: false, error: "That agent is not in the Cartesia account the platform uses." };
    if (!attach.ok) return { ok: false, error: `Cartesia answered ${attach.status} when connecting the agent's call results.` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `Could not reach Cartesia: ${(err as Error).message}` };
  }
}
