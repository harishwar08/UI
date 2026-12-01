import { NextResponse } from "next/server";

import { buildEngineAgent } from "@/lib/engine/agent";
import { engineAuthorized } from "@/lib/engine/auth";
import { newEngineCallId } from "@/lib/engine/dispatch";
import { holdLine, pickIncoming } from "@/lib/numbers/incoming";
import { toE164 } from "@/lib/phone";
import { publicBaseUrl } from "@/lib/public-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { incomingCallVariables, resolveEmployeeContext } from "@/lib/voice/dispatch-lead-call";
import { saveIncomingCall } from "@/lib/voice/incoming-call";

/**
 * Someone rang a number that LiveKit routes to our engine (docs/10, E9), asked by the worker while
 * the phone still rings, with the caller's number (`from`) and what the number's dispatch rule
 * names:
 *   - `phone_number_id`: a business's own number (docs/11, step 3). The number's agent answers,
 *     and the call holds one of its lines;
 *   - `employee_id`: a number set up by hand (voice-agent/setup_inbound.py). That agent answers.
 * The caller is saved as a lead now, as Cartesia's webhook saves its incoming calls, so a call
 * that fails still leaves their number with the owner. Answers the call's id, who answers, the
 * agent as it's live (as /api/engine/agent would) and its {{variables}}, all at once, because the
 * caller is still ringing. The worker reports the call to /api/engine/calls/result like a lead call.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { employee_id?: unknown; phone_number_id?: unknown; from?: unknown } | null;
  const phoneNumberId = typeof body?.phone_number_id === "string" ? body.phone_number_id : "";
  let employeeId = typeof body?.employee_id === "string" ? body.employee_id : "";
  const from = typeof body?.from === "string" ? (toE164(body.from) ?? "") : "";
  if ((!employeeId && !phoneNumberId) || !from) return NextResponse.json({ error: "That isn't an incoming call." }, { status: 400 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "The database isn't configured." }, { status: 503 });

  // The worker turns the caller away on a refusal: the number was removed, or it's paused.
  const pick = phoneNumberId ? await pickIncoming(supabase, phoneNumberId) : null;
  if (pick && !pick.ok) return NextResponse.json({ error: pick.error }, { status: pick.status });
  if (pick) employeeId = pick.employeeId;

  const { data: employee } = await supabase.from("ai_employees").select("id, name, business_id").eq("id", employeeId).maybeSingle();
  if (!employee) return NextResponse.json({ error: "No agent has that id." }, { status: 404 });

  const callId = newEngineCallId();
  const owner = { employeeId: employee.id, employeeName: employee.name, businessId: employee.business_id };
  const [attempt, agent, context] = await Promise.all([
    saveIncomingCall(supabase, callId, from, owner, pick?.number.id),
    buildEngineAgent(supabase, employee.id, { source: "live", baseUrl: await publicBaseUrl() }),
    resolveEmployeeContext(employee.id),
  ]);
  if (!attempt) return NextResponse.json({ error: "Couldn't save the caller." }, { status: 500 });
  if (pick) await holdLine(supabase, pick.number, callId);
  // Not live: the worker asks for it and reports the platform's answer as the call's failure, onto the saved lead.
  if ("error" in agent) return NextResponse.json({ call_id: callId, employee_id: employee.id, error: agent.error });

  const variables = incomingCallVariables(agent, context, { phone: from, leadId: attempt.lead_id });
  return NextResponse.json({ call_id: callId, employee_id: employee.id, agent, variables });
}
