import { after, NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { getWhatsAppProvider } from "@/lib/whatsapp/index";
import { processWebhookEvent, storeWebhookChanges } from "@/lib/whatsapp/webhook-events";

/**
 * Meta's WhatsApp webhook, one URL for every business's number. Set it on the Meta app's
 * WhatsApp product as <APP_PUBLIC_URL>/api/integrations/whatsapp/webhook, with
 * WHATSAPP_VERIFY_TOKEN as the verify token.
 */

/** Meta calls this once when the webhook is set up, to prove we own the URL. */
export async function GET(request: Request) {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  const params = new URL(request.url).searchParams;
  if (verifyToken && params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === verifyToken) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

/**
 * Checks Meta's signature, saves every change as received and answers at once; the
 * handling runs after the reply, so a slow download or send never makes Meta retry.
 * A save that fails answers 500, so Meta retries instead of the event being lost.
 */
export async function POST(request: Request) {
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appSecret) return NextResponse.json({ error: "Not configured" }, { status: 503 });

  const provider = getWhatsAppProvider("meta");
  // The signature covers the exact bytes, so read raw text before parsing.
  const raw = await request.text();
  if (!provider.verifyWebhookSignature(raw, request.headers.get("x-hub-signature-256"), appSecret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  let events;
  try {
    events = await storeWebhookChanges(supabase, provider.splitWebhook(body));
  } catch (err) {
    console.error("[WhatsApp webhook]", err);
    return NextResponse.json({ error: "Could not save the event" }, { status: 500 });
  }

  if (events.length) {
    after(async () => {
      // In order, so a message is saved before a status about it is handled.
      for (const event of events) await processWebhookEvent(supabase, event);
    });
  }
  return NextResponse.json({ received: true });
}
