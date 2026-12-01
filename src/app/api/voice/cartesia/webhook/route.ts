import type { SupabaseClient } from "@supabase/supabase-js";
import { after, NextResponse } from "next/server";

import { findAgentOwner } from "@/lib/cartesia/agents";
import { LEAD_ID_VARIABLE } from "@/lib/cartesia/client";
import {
  FINISHED_CALL_EVENTS,
  hasCartesiaSecret,
  toCallResult,
  type CartesiaWebhookEvent,
} from "@/lib/cartesia/webhook";
import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { afterCallRecorded, recordCallResult, type RecordableAttempt } from "@/lib/voice/call-result";
import { saveIncomingCall } from "@/lib/voice/incoming-call";

type AdminClient = SupabaseClient<Database>;

// A call that ended this recently may still be having its row saved by the dial that placed it.
const ROW_SAVE_GRACE_MS = 30_000;

/**
 * Receives Cartesia's call events. A finished call is saved onto its attempt, then
 * billed, delivered and counted towards its campaign. Calls we placed are matched by
 * call id; any other call to a client's agent (an inbound call or a browser preview) is
 * saved as a new lead for that client. A call that carries one of our lead ids is one we placed,
 * never an inbound caller: one whose row isn't saved yet is asked for again (503), and one whose
 * row never got saved is saved under its lead. Cartesia retries a 5xx, so a failed save answers
 * 500; a 401 or 400 is never retried.
 */
export async function POST(request: Request) {
  if (!hasCartesiaSecret(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const event = (await request.json().catch(() => null)) as CartesiaWebhookEvent | null;
  if (!event?.type) return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  if (!FINISHED_CALL_EVENTS.has(event.type)) return NextResponse.json({ received: true });

  const callId = event.call?.id ?? event.call_id;
  if (!callId) return NextResponse.json({ error: "Missing call id" }, { status: 400 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  // The agent that took the call: a campaign retry can dial a lead through another agent than the lead's own.
  const owner = await findAgentOwner(supabase, event.call?.agent_id ?? event.agent_id);
  let attempt = await findPlacedAttempt(supabase, callId, event);
  if (!attempt) {
    const leadId = event.call?.dynamic_variables?.[LEAD_ID_VARIABLE];
    if (typeof leadId === "string" && leadId) {
      const recovered = await recoverPlacedAttempt(supabase, callId, leadId, event);
      if (recovered === "wait") return NextResponse.json({ error: "This call's row isn't saved yet" }, { status: 503 });
      attempt = recovered;
    } else {
      attempt = await saveIncomingCall(supabase, callId, event.call?.telephony_params?.from ?? "", owner);
    }
  }
  // An unlinked agent, such as the shared one previewed in the Playground, has no client to save under.
  if (!attempt) return NextResponse.json({ received: true, matched: false });

  const result = { ...toCallResult(event), aiEmployeeId: owner?.employeeId ?? null };
  let saved: boolean;
  try {
    saved = await recordCallResult(supabase, attempt, result);
  } catch (err) {
    console.error("[Cartesia webhook]", err, callId);
    return NextResponse.json({ error: "Could not save call result" }, { status: 500 });
  }

  // Answer first; slow or failing destinations must not delay or fail the webhook.
  if (saved) after(() => afterCallRecorded(supabase, attempt, result));

  return NextResponse.json({ received: true, call_id: callId });
}

/** The attempt for a call we placed: by call id, else by the lead id we sent with it. */
async function findPlacedAttempt(
  supabase: AdminClient,
  callId: string,
  event: CartesiaWebhookEvent
): Promise<RecordableAttempt | null> {
  const { data: byCall } = await supabase.from("call_attempts").select("id, lead_id").eq("attempt_id", callId).maybeSingle();
  if (byCall) return byCall;

  const leadId = event.call?.dynamic_variables?.[LEAD_ID_VARIABLE];
  if (typeof leadId !== "string" || !leadId) return null;
  const { data: byLead } = await supabase
    .from("call_attempts")
    .select("id, lead_id")
    .eq("lead_id", leadId)
    .eq("status", "dispatched")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return byLead;
}

/**
 * A call we placed (it carries the lead's id) with no row: the dial that placed it hasn't saved it
 * yet ("wait", for Cartesia to send it again), or couldn't save it at all, so it's saved now under
 * its lead. Either way the attempt id stays unique, so the dial's late save and this one find the
 * same row. Null when the lead isn't ours any more.
 */
async function recoverPlacedAttempt(
  supabase: AdminClient,
  callId: string,
  leadId: string,
  event: CartesiaWebhookEvent
): Promise<RecordableAttempt | "wait" | null> {
  const ended = Date.parse(event.call?.end_time ?? event.call?.start_time ?? "");
  if (Number.isFinite(ended) && Date.now() - ended < ROW_SAVE_GRACE_MS) return "wait";

  const { data: lead } = await supabase.from("leads").select("id, business_id").eq("id", leadId).maybeSingle();
  if (!lead) return null;
  const { data: saved, error } = await supabase
    .from("call_attempts")
    .insert({ lead_id: lead.id, business_id: lead.business_id, attempt_id: callId, status: "dispatched" })
    .select("id, lead_id")
    .single();
  if (saved) {
    console.warn(`[Cartesia webhook] call ${callId} had no row; saved under lead ${lead.id}`);
    return saved;
  }
  if (error?.code !== "23505") {
    // Asked for again rather than lost.
    console.error(`[Cartesia webhook] couldn't save call ${callId} under lead ${lead.id}: ${error?.message}`);
    return "wait";
  }
  const { data: existing } = await supabase.from("call_attempts").select("id, lead_id").eq("attempt_id", callId).maybeSingle();
  return existing;
}
