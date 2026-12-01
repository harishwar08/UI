import { after, NextResponse } from "next/server";

import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import { whatsAppToolId } from "@/lib/cartesia/whatsapp-tool";
import { saveMetaToken, saveWhatsAppSettings } from "@/lib/whatsapp/connect";
import { metaFormCredentials } from "@/lib/whatsapp/meta-token";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";
import { campaignProblem, sanitizeCampaign } from "@/lib/whatsapp/settings";

/**
 * A business sends WhatsApp straight through Meta's Cloud API with its own Meta app: the number's
 * Phone number ID and a permanent system-user token, saved once for every AI employee, and the
 * approved template they send, with its values and when it goes. A save without a token keeps the
 * saved one. Disconnecting is the same as for any number (DELETE /api/integrations/whatsapp/connect).
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;
  const { supabase, businessId } = auth;

  const campaign = sanitizeCampaign(body?.campaign);
  const problem = campaignProblem(campaign, Boolean(whatsAppToolId()), "meta");
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const form = await metaFormCredentials(supabase, businessId, body);
  if ("error" in form) return NextResponse.json({ error: form.error }, { status: form.status });
  const saved = await saveMetaToken(supabase, businessId, form.credentials);
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: 400 });

  const { error } = await saveWhatsAppSettings(supabase, businessId, { campaign });
  if (beforeWhatsAppMigration(error)) return NextResponse.json({ error: "WhatsApp isn't set up in the database yet." }, { status: 503 });
  if (error) return NextResponse.json({ error: "Could not save the template." }, { status: 500 });

  // Its agents learn what they can now promise, and get the tool when it sends during calls.
  after(() => syncBusinessAgents(supabase, businessId));
  return NextResponse.json({ ok: true, displayPhone: saved.displayPhone }, { status: 201 });
}
