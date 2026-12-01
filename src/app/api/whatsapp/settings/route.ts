import { after, NextResponse } from "next/server";

import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import { saveWhatsAppSettings } from "@/lib/whatsapp/connect";
import { beforeWhatsAppMigration } from "@/lib/whatsapp/migration";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";
import { sanitizeWhatsAppSettings } from "@/lib/whatsapp/settings";

/** Turns WhatsApp follow-ups on or off, and caps the files per follow-up, for the business's AI employees. */
export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;
  const { supabase, businessId } = auth;

  const { enabled, maxFiles } = sanitizeWhatsAppSettings({ enabled: body?.enabled, maxFiles: body?.maxFiles });
  // Only these two: an AiSensy campaign is saved with the AiSensy setup.
  const { error } = await saveWhatsAppSettings(supabase, businessId, { enabled, maxFiles });
  if (beforeWhatsAppMigration(error)) return NextResponse.json({ error: "WhatsApp isn't set up in the database yet." }, { status: 503 });
  if (error) return NextResponse.json({ error: "Could not save the settings." }, { status: 500 });

  // On or off changes what the agent may promise.
  after(() => syncBusinessAgents(supabase, businessId));
  return NextResponse.json({ ok: true, settings: { enabled, maxFiles } });
}
