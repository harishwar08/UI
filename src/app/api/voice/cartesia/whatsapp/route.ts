import { NextResponse } from "next/server";

import { findAgentOwner } from "@/lib/cartesia/agents";
import { hasCartesiaSecret } from "@/lib/cartesia/webhook";
import { toE164 } from "@/lib/phone";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendCampaignDuringCall } from "@/lib/whatsapp/send-campaign";

const field = (value: unknown, max = 200) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/**
 * The agent's send_whatsapp tool, called by Cartesia mid-call (see whatsapp-tool.ts). Cartesia
 * fills the agent, the call and both numbers from the call itself; the model only says another
 * number the caller gave, and what they asked for. Answers in plain text, which Cartesia passes
 * to the model as the tool result.
 */
export async function POST(request: Request) {
  if (!hasCartesiaSecret(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const supabase = createAdminClient();
  if (!supabase) return text("WhatsApp is unavailable right now. Tell the caller the team will send it after the call.", 503);

  const owner = await findAgentOwner(supabase, field(body?.agent_id) || undefined);
  if (!owner) return text("This agent is not linked to a business, so nothing can be sent. Tell the caller the team will follow up.");

  // The customer is the number dialled on calls we place, and the caller on calls to the business.
  const onCall = field(body?.direction) === "outbound" ? field(body?.called_number) : field(body?.caller_number);
  const to = toE164(field(body?.phone)) ?? toE164(onCall);
  const askedFor = field(body?.asked_for) ? [field(body?.asked_for, 80)] : [];

  try {
    const reply = await sendCampaignDuringCall(supabase, owner, { callId: field(body?.call_id), to, askedFor });
    return text(reply.say);
  } catch (err) {
    console.error("[Cartesia WhatsApp]", err);
    return text("It could not be sent right now. Tell the caller the team will send it on WhatsApp after the call.", 500);
  }
}

function text(body: string, status = 200) {
  return new NextResponse(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
