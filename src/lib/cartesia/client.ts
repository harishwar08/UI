import { CARTESIA_API } from "@/lib/cartesia/api";
import { GENERIC_ENQUIRY } from "@/lib/voice/agent-settings";
import type { CallBrief } from "@/lib/voice/dispatch-lead-call";

export const CARTESIA_VERSION = "2026-08-14";

/** The dynamic variable that carries our lead id, so the webhook can find a call by it. */
export const LEAD_ID_VARIABLE = "platform_lead_id";

/** The headers every Cartesia API request needs. Throws when the key is not set. */
export function cartesiaHeaders(): Record<string, string> {
  return {
    "X-API-Key": requireSetting("CARTESIA_API_KEY"),
    "Cartesia-Version": CARTESIA_VERSION,
    "Content-Type": "application/json",
  };
}

function requireSetting(name: string): string {
  const value = process.env[name]?.trim();
  // classifyCallError reads "<NAME> is not set" as a settings problem.
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/**
 * The values a Cartesia agent can use as {{name}} in its instructions and greeting.
 * The agent is trained in Cartesia's console and a linked one carries the documents in its
 * instructions, so a call sends this lead's details, plus the knowledge base under the
 * names in `knowledgeVariables` ({{business_description}}, {{knowledge}}) that the agent
 * uses; null sends both. Empty values are left out so they never blank a default.
 */
export function toCartesiaVariables(
  brief: CallBrief,
  leadId?: string,
  callContext?: string,
  knowledgeVariables: ReadonlySet<string> | null = null
): Record<string, string> {
  const v = brief.values;
  const knowledgeAs = (name: string) => (!knowledgeVariables || knowledgeVariables.has(name) ? brief.knowledge : "");
  const vars: Record<string, string> = {
    name: v.lead_name,
    customer_name: v.lead_name,
    lead_name: v.lead_name,
    lead_phone: v.lead_phone,
    lead_enquiry: v.lead_enquiry,
    interested_in: v.lead_enquiry === GENERIC_ENQUIRY ? "" : v.lead_enquiry,
    business_name: v.business_name,
    business_type: v.business_type,
    business_description: knowledgeAs("business_description"),
    knowledge: knowledgeAs("knowledge"),
    // Why this call, e.g. the callback the customer asked for; usable as {{call_context}}.
    call_context: callContext ?? "",
    [LEAD_ID_VARIABLE]: leadId ?? "",
  };
  return Object.fromEntries(Object.entries(vars).filter(([, value]) => value?.trim()));
}

/**
 * Places one outbound call through the given agent, from CARTESIA_FROM_NUMBER_ID. There is no
 * default agent: every agent belongs to one business. The returned call id comes back on the
 * webhook.
 */
export async function placeCartesiaCall(call: {
  toNumber: string;
  variables: Record<string, string>;
  agentId: string;
}): Promise<{ success: true; callId: string } | { success: false; error: string }> {
  let headers: Record<string, string>;
  let fromNumberId: string;
  const agentId = call.agentId;
  if (!agentId) return { success: false, error: "No agent was given for this call." };
  try {
    headers = cartesiaHeaders();
    fromNumberId = requireSetting("CARTESIA_FROM_NUMBER_ID");
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }

  let res: Response;
  try {
    res = await fetch(`${CARTESIA_API}/agents/calls`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        agent_id: agentId,
        from_number_id: fromNumberId,
        outbound_calls: [{ to_number: call.toNumber, dynamic_variables: call.variables }],
      }),
    });
  } catch (err) {
    return { success: false, error: `Could not reach Cartesia: ${(err as Error).message}` };
  }

  const body = (await res.json().catch(() => null)) as {
    message?: string;
    title?: string;
    calls?: { agent_call_id?: string; error?: unknown }[];
  } | null;
  if (!res.ok) {
    return { success: false, error: `Cartesia API error (${res.status}): ${body?.message || body?.title || res.statusText}` };
  }

  // Each destination succeeds or fails on its own; we send one.
  const placed = body?.calls?.[0];
  if (placed?.agent_call_id) return { success: true, callId: placed.agent_call_id };
  const reason = typeof placed?.error === "string" ? placed.error : JSON.stringify(placed?.error ?? body);
  return { success: false, error: `Cartesia API error: ${reason.slice(0, 500)}` };
}

/**
 * A call's recording as WAV bytes, or null when Cartesia has none. Cartesia always sends
 * the whole file (it ignores Range), so a few recent ones are kept in memory: the player
 * asks for a recording piece by piece, and each piece would otherwise download it again.
 */
export async function fetchCallRecording(callId: string): Promise<ArrayBuffer | null> {
  const cached = recordingCache.get(callId);
  if (cached) return cached;

  const url = `${CARTESIA_API}/agents/calls/${encodeURIComponent(callId)}/audio`;
  let res = await fetch(url, { headers: cartesiaHeaders() });
  // Calls made before the move to the Scale account (13 Nov 2026) are kept in the old account.
  const previous = process.env.CARTESIA_PREVIOUS_API_KEY?.trim();
  if (res.status === 404 && previous) res = await fetch(url, { headers: { ...cartesiaHeaders(), "X-API-Key": previous } });
  if (!res.ok) return null;
  const audio = await res.arrayBuffer();

  recordingCache.set(callId, audio);
  if (recordingCache.size > RECORDINGS_KEPT) recordingCache.delete(recordingCache.keys().next().value!);
  return audio;
}

const RECORDINGS_KEPT = 4;
const recordingCache = new Map<string, ArrayBuffer>();

