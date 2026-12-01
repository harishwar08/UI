import { NextResponse } from "next/server";

import { toE164 } from "@/lib/phone";
import { metaFormCredentials } from "@/lib/whatsapp/meta-token";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";
import { sendCampaignTest } from "@/lib/whatsapp/send-campaign";
import { sanitizeCampaign } from "@/lib/whatsapp/settings";

/**
 * The Meta setup form's "Send a test": the template as it stands in the form, unsaved, to the
 * owner's own number, with the token in the form or else the saved one. Meta's answer checks the
 * Phone number ID, the token, the template's name and language, and its variables all at once.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;
  const { supabase, businessId } = auth;

  const to = toE164(typeof body?.phone === "string" ? body.phone : "");
  if (!to) return NextResponse.json({ error: "Enter your WhatsApp number with its country code, e.g. +91 98765 43210." }, { status: 400 });
  const campaign = sanitizeCampaign(body?.campaign);
  if (!campaign) return NextResponse.json({ error: "Enter your template's name on the Setup tab first." }, { status: 400 });

  const form = await metaFormCredentials(supabase, businessId, body);
  if ("error" in form) return NextResponse.json({ error: form.error }, { status: form.status });

  const result = await sendCampaignTest(supabase, businessId, { provider: "meta", credentials: form.credentials }, campaign, to);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, to });
}
