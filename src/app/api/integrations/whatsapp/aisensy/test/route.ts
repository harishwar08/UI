import { NextResponse } from "next/server";

import { toE164 } from "@/lib/phone";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";
import { sendCampaignTest } from "@/lib/whatsapp/send-campaign";
import { aisensySenderId } from "@/lib/whatsapp/senders";
import { sanitizeCampaign } from "@/lib/whatsapp/settings";
import { decryptSecret } from "@/lib/whatsapp/token-crypto";

/**
 * The setup form's "Send a test": the campaign as it stands in the form, unsaved, to the owner's
 * own number, with the key in the form or else the saved one. AiSensy's answer is the only check
 * there is that the key and the campaign are right.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;
  const { supabase, businessId } = auth;

  const to = toE164(typeof body?.phone === "string" ? body.phone : "");
  if (!to) return NextResponse.json({ error: "Enter your WhatsApp number with its country code, e.g. +91 98765 43210." }, { status: 400 });
  const campaign = sanitizeCampaign(body?.campaign);
  if (!campaign) return NextResponse.json({ error: "Enter the name of your API campaign in AiSensy first." }, { status: 400 });

  let apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim().slice(0, 500) : "";
  if (!apiKey) {
    // Every column, so this works whether or not the phase 29 migration has added provider.
    const { data: sender, error } = await supabase.from("whatsapp_senders").select("*").eq("business_id", businessId).maybeSingle();
    if (beforeWhatsAppMigration(error)) return NextResponse.json({ error: "WhatsApp isn't set up in the database yet." }, { status: 503 });
    if (sender?.provider !== "aisensy" || !sender.access_token_encrypted) {
      return NextResponse.json({ error: "Paste your AiSensy API key on the Setup tab first." }, { status: 400 });
    }
    try {
      apiKey = decryptSecret(sender.access_token_encrypted);
    } catch {
      return NextResponse.json({ error: "The saved API key can't be read. Paste it again on the Setup tab." }, { status: 400 });
    }
  }

  const sender = { provider: "aisensy" as const, credentials: { phoneNumberId: aisensySenderId(businessId), accessToken: apiKey } };
  const result = await sendCampaignTest(supabase, businessId, sender, campaign, to);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, to });
}
