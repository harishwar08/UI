import { NextResponse } from "next/server";

import { engineAuthorized } from "@/lib/engine/auth";
import { toE164 } from "@/lib/phone";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendCampaignDuringCall } from "@/lib/whatsapp/send-campaign";

const field = (value: unknown, max = 200) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/**
 * The send_whatsapp tool our engine's agents call during a call with { employee_id, call_id,
 * call_phone, phone?, asked_for? }. The same send as Cartesia's tool (/api/voice/cartesia/whatsapp):
 * the worker fills the agent, the call and the number it dialled; the model only says another
 * number the caller gave, and what they asked for. Answered in plain text for the model.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const supabase = createAdminClient();
  if (!supabase) return text("WhatsApp is unavailable right now. Tell the caller the team will send it after the call.", 503);

  const { data: employee } = await supabase.from("ai_employees").select("id, name, business_id").eq("id", field(body?.employee_id)).maybeSingle();
  if (!employee?.business_id) return text("This agent is not linked to a business, so nothing can be sent. Tell the caller the team will follow up.");

  const to = toE164(field(body?.phone)) ?? toE164(field(body?.call_phone));
  const askedFor = field(body?.asked_for) ? [field(body?.asked_for, 80)] : [];
  try {
    const owner = { employeeId: employee.id, employeeName: employee.name, businessId: employee.business_id };
    const reply = await sendCampaignDuringCall(supabase, owner, { callId: field(body?.call_id), to, askedFor });
    return text(reply.say);
  } catch (err) {
    console.error("[Engine WhatsApp]", err);
    return text("It could not be sent right now. Tell the caller the team will send it on WhatsApp after the call.", 500);
  }
}

function text(body: string, status = 200) {
  return new NextResponse(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
