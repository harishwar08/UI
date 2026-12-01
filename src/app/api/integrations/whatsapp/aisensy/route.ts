import { after, NextResponse } from "next/server";

import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import { whatsAppToolId } from "@/lib/cartesia/whatsapp-tool";
import { saveAisensyKey, saveWhatsAppSettings } from "@/lib/whatsapp/connect";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";
import { campaignProblem, sanitizeCampaign } from "@/lib/whatsapp/settings";

const MAX_KEY = 500;

/**
 * A business sends WhatsApp through AiSensy: its project's API key, saved once for every AI
 * employee, and the API campaign they send, with its values and when it goes. A save without a
 * key keeps the saved one. Disconnecting is the same as for any number (DELETE
 * /api/integrations/whatsapp/connect).
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;
  const { supabase, businessId } = auth;

  const campaign = sanitizeCampaign(body?.campaign);
  const problem = campaignProblem(campaign, Boolean(whatsAppToolId()));
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  // A new key to save; none keeps the saved one.
  const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  if (apiKey.length > MAX_KEY) return NextResponse.json({ error: "That doesn't look like an AiSensy API key." }, { status: 400 });
  if (apiKey) {
    const saved = await saveAisensyKey(supabase, businessId, apiKey);
    if (saved.error) return NextResponse.json({ error: saved.error }, { status: 500 });
  } else {
    // Every column, so this works whether or not the phase 29 migration has added provider.
    const { data: sender, error } = await supabase.from("whatsapp_senders").select("*").eq("business_id", businessId).maybeSingle();
    if (beforeWhatsAppMigration(error)) return NextResponse.json({ error: "WhatsApp isn't set up in the database yet." }, { status: 503 });
    if (sender?.provider !== "aisensy" || !sender.access_token_encrypted) {
      return NextResponse.json({ error: "Paste your AiSensy API key." }, { status: 400 });
    }
  }

  const { error } = await saveWhatsAppSettings(supabase, businessId, { campaign });
  if (beforeWhatsAppMigration(error)) return NextResponse.json({ error: "WhatsApp isn't set up in the database yet." }, { status: 503 });
  if (error) return NextResponse.json({ error: "Could not save the campaign." }, { status: 500 });

  // Its agents learn what they can now promise, and get the tool when it sends during calls.
  after(() => syncBusinessAgents(supabase, businessId));
  return NextResponse.json({ ok: true }, { status: 201 });
}
