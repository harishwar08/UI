import { NextResponse } from "next/server";

import { syncFollowupTemplates } from "@/lib/whatsapp/connect";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";

/** "Check again": submits any follow-up template the account is missing and reads each one's review status. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;

  const { error } = await syncFollowupTemplates(auth.supabase, auth.businessId);
  return error ? NextResponse.json({ error }, { status: 502 }) : NextResponse.json({ ok: true });
}
