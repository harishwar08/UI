import { after, NextResponse } from "next/server";

import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import { connectBusinessNumber, disconnectBusinessNumber, syncFollowupTemplates } from "@/lib/whatsapp/connect";
import { requireWhatsAppOwner } from "@/lib/whatsapp/owner-access";

const META_ID = /^\d{6,25}$/;
const optionalId = (value: unknown) => (typeof value === "string" && META_ID.test(value) ? value : null);

/**
 * A business connects its own number: the page posts what Meta's signup popup returned, at once,
 * since the code expires in 30 seconds. Templates are submitted after the reply; they take a while.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;
  const { supabase, businessId } = auth;

  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const wabaId = optionalId(body?.wabaId);
  if (!code || !wabaId) return NextResponse.json({ error: "The signup didn't finish. Please connect again." }, { status: 400 });

  const outcome = await connectBusinessNumber(supabase, businessId, {
    code,
    wabaId,
    phoneNumberId: optionalId(body?.phoneNumberId),
    metaBusinessId: optionalId(body?.metaBusinessId),
    mode: body?.mode === "coexistence" ? "coexistence" : "new",
  });
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: 400 });

  after(async () => {
    await syncFollowupTemplates(supabase, businessId);
    // Its agents learn what they can now promise to send.
    await syncBusinessAgents(supabase, businessId);
  });
  return NextResponse.json({ ok: true, displayPhone: outcome.displayPhone }, { status: 201 });
}

export async function DELETE(request: Request) {
  const body = await request.json().catch(() => null);
  const auth = await requireWhatsAppOwner(body?.businessId);
  if ("error" in auth) return auth.error;
  const { supabase, businessId } = auth;

  const { error } = await disconnectBusinessNumber(supabase, businessId);
  if (error) return NextResponse.json({ error: "Could not disconnect the number." }, { status: 500 });
  after(() => syncBusinessAgents(supabase, businessId));
  return NextResponse.json({ ok: true });
}
