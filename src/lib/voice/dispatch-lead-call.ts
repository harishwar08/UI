import { agentKnowledgeUse, knowledgeUseOf } from "@/lib/cartesia/agent-knowledge";
import { placeCartesiaCall, toCartesiaVariables } from "@/lib/cartesia/client";
import type { Business } from "@/lib/database.types";
import { liveEngineCallAgent, type EngineAgent } from "@/lib/engine/agent";
import { newEngineCallId, placeEngineCall } from "@/lib/engine/dispatch";
import { agentRuntime, engineHasRoom, type Runtime } from "@/lib/engine/switch";
import { freeLines, LINES_BUSY, mayUsePlatformNumber, NO_NUMBER, NUMBERS_PAUSED, releaseLine, takeLine } from "@/lib/numbers/lines";
import { formatE164PhoneNumber } from "@/lib/phone";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_AGENT_SETTINGS,
  effectiveInstructions,
  fillTemplate,
  GENERIC_ENQUIRY,
  languageRules,
  sanitizeAgentSettings,
  type AgentSettings,
} from "@/lib/voice/agent-settings";
import { captureBriefing, sanitizeCaptureFields } from "@/lib/voice/capture-fields";
import { bundleKnowledge, loadKnowledgeDocs } from "@/lib/voice/knowledge-bundle";
import { localizeGreeting } from "@/lib/voice/localize-greeting";
import { publishedActions, whatsappDuringCallOn } from "@/lib/studio/agent-actions";
import { loadWhatsAppBriefing } from "@/lib/whatsapp/briefing";

export type DispatchLeadCallOptions = {
  aiEmployeeId?: string | null;
  customerName?: string;
  phoneNumber: string;
  reason?: string;
  leadId?: string;
  /** Sent to the agent as {{call_context}}, e.g. "Calling back at 9:30 PM as the customer asked". */
  callContext?: string;
  /** The business placing the call: its employee must be its own, and its account type sets the rules. */
  businessId?: string;
  /**
   * Asked just before dialling, with the voice the live agent speaks in (null when Cartesia couldn't
   * say); a refusal places no call. Lets the credit check use the voice the call is charged at.
   */
  beforeDial?: (voiceId: string | null) => Promise<{ ok: true } | { ok: false; error: string }>;
  /**
   * Places it there whatever the agent runs on: "cartesia" for the engine's fallback
   * (engine/fallback.ts), either for scripts/engine-call.ts. The engine still needs a worker with room.
   */
  runtime?: Runtime;
};

export type DispatchLeadCallResult =
  // voiceId: the voice the live agent spoke in as the call was placed; null when Cartesia couldn't say.
  // phoneNumberId: the business's own number it went out from, if it did.
  | { success: true; attemptId: string; voiceId: string | null; phoneNumberId?: string | null }
  // wait: no call was placed because the business's own lines are all busy, or paused; it should be
  // placed again soon rather than counted as failed.
  | { success: false; error: string; wait?: "busy" | "paused" };

/** A line taken on one of the business's own numbers for the call about to be placed (numbers/lines.ts). */
type OwnLine = { callId: string; trunkId: string; phoneNumberId: string };

export type ResolvedContext = {
  /** The business's own Cartesia agent; with none, no call is placed. */
  cartesiaAgentId: string | null;
  /** The business that owns the employee; null when no employee was found. */
  businessId: string | null;
  businessName: string;
  businessType: string;
  employeeName: string;
  settings: AgentSettings;
  knowledge: string;
  captureBriefing: string;
  /** What the agent can promise to send on WhatsApp after the call; empty when nothing. */
  whatsappBriefing: string;
};

/**
 * The business, its settings and its knowledge flattened into one block, since a
 * voice agent takes business facts as prose rather than structured records.
 */
export async function resolveEmployeeContext(aiEmployeeId?: string | null): Promise<ResolvedContext> {
  const context: ResolvedContext = {
    cartesiaAgentId: null,
    businessId: null,
    businessName: "Our Business",
    businessType: "Consumer & Commercial Services",
    employeeName: "Voice Agent",
    settings: DEFAULT_AGENT_SETTINGS,
    knowledge: "",
    captureBriefing: "",
    whatsappBriefing: "",
  };

  if (!aiEmployeeId) return context;

  const supabase = createAdminClient();
  if (!supabase) return context;

  const { data: employee } = await supabase
    .from("ai_employees")
    .select("*, businesses(*)")
    .eq("id", aiEmployeeId)
    .single();

  if (!employee) return context;

  context.employeeName = employee.name;
  context.businessId = employee.business_id;
  // Absent until the phase 19 migration is applied; calls then use the shared agent.
  context.cartesiaAgentId = employee.cartesia_agent_id ?? null;
  context.captureBriefing = captureBriefing(sanitizeCaptureFields(employee.capture_fields));
  context.settings = sanitizeAgentSettings(employee.agent_settings);

  // The typed client declares no relationships, so it can't type the businesses(*) join.
  const business = (employee as unknown as { businesses?: Pick<Business, "name" | "industry"> | null }).businesses;
  if (business) {
    context.businessName = business.name || context.businessName;
    context.businessType = business.industry || context.businessType;
  }

  const [docs, whatsappBriefing] = await Promise.all([
    loadKnowledgeDocs(supabase, employee).catch(() => []),
    // As the agent was published; one whose switches can't be read is told what it was before the Studio.
    publishedActions(supabase, employee.id).then(whatsappDuringCallOn, () => true).then((duringCall) => loadWhatsAppBriefing(supabase, employee, duringCall)),
  ]);
  context.whatsappBriefing = whatsappBriefing;
  if (!docs.length) return context;

  const header: string[] = [
    "BUSINESS OVERVIEW:",
    `Company Name: ${context.businessName}`,
    `Representative AI: ${context.employeeName}`,
    `Business Category: ${context.businessType}`,
    "\nVERIFIED BUSINESS FACTS, PRODUCTS & PRICING (FROM DATABASE):",
  ];

  context.knowledge = bundleKnowledge(header, docs).text;
  return context;
}

export type CallBrief = {
  /** Every {{variable}} value for this call: built-ins win over the owner's custom ones. */
  values: Record<string, string>;
  knowledge: string;
  greeting: string;
  /** The full instructions with every variable filled, as the agent should read them. */
  instructions: string;
  /** The language settings spelled out, since providers only take a starting language. */
  languageRules: string;
};

/**
 * Everything the agent is told for one call, in provider-neutral form. Real calls,
 * the test chat and automated tests all use this, so a test sees exactly what a
 * call would.
 */
export function buildCallBrief(
  context: ResolvedContext,
  lead: { name: string; phone: string; reason?: string },
  greetingOverride?: string
): CallBrief {
  const facts =
    context.knowledge ||
    `Business Name: ${context.businessName}\nRepresentative: ${context.employeeName}\nType: ${context.businessType}\nRole: Sales, Lead Inquiries, and Customer Support.`;
  const knowledge = [facts, context.captureBriefing, context.whatsappBriefing].filter(Boolean).join("\n\n");

  const custom = Object.fromEntries(context.settings.variables.map((v) => [v.key, v.value]));
  const values: Record<string, string> = {
    ...custom,
    business_name: context.businessName,
    business_type: context.businessType,
    business_description: knowledge,
    lead_name: lead.name,
    lead_phone: lead.phone,
    preferred_language: context.settings.startingLanguage,
    lead_enquiry: lead.reason || GENERIC_ENQUIRY,
    interested_product: "Services & Products from catalog",
  };

  return {
    values,
    knowledge,
    greeting: fillTemplate(greetingOverride || context.settings.greeting, values),
    instructions: fillTemplate(effectiveInstructions(context.settings), values),
    languageRules: languageRules(context.settings),
  };
}

/** The brief with its greeting translated into the starting language, as the caller will hear it. */
export async function prepareCallBrief(
  context: ResolvedContext,
  lead: { name: string; phone: string; reason?: string },
  greetingOverride?: string
): Promise<CallBrief> {
  const brief = buildCallBrief(context, lead, greetingOverride);
  return { ...brief, greeting: await localizeGreeting(brief.greeting, context.settings.startingLanguage) };
}

/**
 * Places a lead's call through Cartesia. The agent itself (instructions, greeting, voice,
 * language) is built in the Studio, and a linked agent carries the business's
 * documents in its instructions (see syncAgentKnowledge); the call carries this lead as
 * dynamic variables. Results come back on /api/voice/cartesia/webhook. An agent switched to our
 * own engine (engine/switch.ts) is called there instead while a worker has room, and reports on
 * /api/engine/calls/result. So is an agent with a number of its business's own (docs/11), since
 * only the engine can call from it; when all its lines are busy the call isn't placed and the
 * result says to wait.
 */
export async function dispatchLeadCall(options: DispatchLeadCallOptions): Promise<DispatchLeadCallResult> {
  if (!options.phoneNumber) {
    return { success: false, error: "Phone number is required to place a voice call." };
  }

  const context = await resolveEmployeeContext(options.aiEmployeeId);
  // Another business's employee would put that business's agent and knowledge on this call.
  if (options.businessId && context.businessId && context.businessId !== options.businessId) {
    return { success: false, error: "This agent belongs to another business, so no call was placed." };
  }
  if (options.aiEmployeeId && options.runtime !== "cartesia") {
    const supabase = createAdminClient();
    const callId = newEngineCallId();
    const pick = supabase && context.businessId ? await takeLine(supabase, context.businessId, options.aiEmployeeId, callId) : null;
    if (pick?.kind === "busy" || pick?.kind === "paused") {
      return { success: false, error: pick.kind === "busy" ? LINES_BUSY : NUMBERS_PAUSED, wait: pick.kind };
    }
    if (pick?.kind === "none") return { success: false, error: NO_NUMBER };
    const line = pick?.kind === "own" ? { callId, trunkId: pick.trunkId, phoneNumberId: pick.phoneNumberId } : undefined;
    const placed = await dispatchEngineLeadCall(options.aiEmployeeId, options, context, line);
    // A call that didn't go out on the line gives it back; with no engine it goes out on Cartesia,
    // from the platform's number (checked below).
    if (line && supabase && !placed?.success) await releaseLine(supabase, callId);
    if (placed) return placed;
    if (line) console.warn(`[Numbers] ${options.aiEmployeeId}: the engine couldn't take the call, so it goes from the platform's number if allowed`);
  }
  // Cartesia calls only from the platform's number, which is for our own accounts (phase 58).
  const admin = context.businessId ? createAdminClient() : null;
  if (admin && context.businessId && !(await mayUsePlatformNumber(admin, context.businessId))) {
    // With a number of its own, only the engine can call from it, and the engine didn't take this call.
    const own = (await freeLines(admin, context.businessId, options.aiEmployeeId ?? null)) !== null;
    return { success: false, error: own ? "Our voice engine couldn't take the call. Try again in a minute." : NO_NUMBER };
  }
  // Every business calls only through an agent of its own. The server's default agent
  // (CARTESIA_AGENT_ID) belongs to one business, so falling back to it would ring this lead with
  // another business's script and knowledge.
  if (!context.cartesiaAgentId) {
    return { success: false, error: "This agent isn't published yet, so no call was placed. Publish it in the Studio first." };
  }
  // The knowledge also goes as a variable only to agents whose instructions ask for it, and
  // to any agent Cartesia can't be asked about, since a missing variable would leave a gap.
  const use = await agentKnowledgeUse(context.cartesiaAgentId);
  // What to find out is in the agent's synced knowledge once a sync has written it there; until
  // then the variable still carries it, so the agent is never told it twice or not at all.
  const brief = buildCallBrief(use?.captureSynced ? { ...context, captureBriefing: "" } : context, {
    name: options.customerName?.trim() || "Valued Customer",
    phone: options.phoneNumber,
    reason: options.reason,
  });
  const knowledgeVariables = use?.variables ?? null;
  const voiceId = use?.voiceId ?? null;
  const allowed = await options.beforeDial?.(voiceId);
  if (allowed && !allowed.ok) return { success: false, error: allowed.error };

  const result = await placeCartesiaCall({
    agentId: context.cartesiaAgentId,
    toNumber: formatE164PhoneNumber(options.phoneNumber),
    variables: toCartesiaVariables(brief, options.leadId, options.callContext, knowledgeVariables),
  });
  return result.success ? { success: true, attemptId: result.callId, voiceId } : { success: false, error: result.error };
}

/**
 * Places the call on our own engine (docs/10) with the same variables a Cartesia call gets, from
 * the business's own number when `line` holds one of its lines, whatever the agent's runtime.
 * Null when the engine can't take it, so the call goes out on the agent's Cartesia copy instead.
 */
async function dispatchEngineLeadCall(
  employeeId: string,
  options: DispatchLeadCallOptions,
  context: ResolvedContext,
  line?: OwnLine
): Promise<DispatchLeadCallResult | null> {
  const supabase = createAdminClient();
  if (!supabase) return null;
  if (!line && (options.runtime ?? (await agentRuntime(supabase, employeeId))) !== "engine") return null;
  if (!(await engineHasRoom(supabase))) {
    console.warn(`[Engine] ${employeeId}: no engine worker has room; calling on Cartesia instead`);
    return null;
  }
  // Only the live version's voice and prompt: the worker builds the whole agent (knowledge,
  // dictionary, tools) as it takes the call, so building it here too would only double the reads.
  const agent = await liveEngineCallAgent(supabase, employeeId);
  if ("error" in agent) {
    console.warn(`[Engine] ${employeeId}: ${agent.error}; calling on Cartesia instead`);
    return null;
  }
  const allowed = await options.beforeDial?.(agent.voiceId);
  if (allowed && !allowed.ok) return { success: false, error: allowed.error };

  const placed = await placeEngineCall({
    employeeId,
    callId: line?.callId,
    trunkId: line?.trunkId,
    toNumber: formatE164PhoneNumber(options.phoneNumber),
    variables: engineCallVariables(
      // The worker adds the knowledge section below this prompt, and it carries what to find out
      // whenever there is anything (knowledge-section.ts): said so here, as reading it would say.
      { ...agent, captureSynced: Boolean(context.captureBriefing) },
      context,
      {
        name: options.customerName?.trim() || "Valued Customer",
        phone: options.phoneNumber,
        reason: options.reason,
        leadId: options.leadId,
        callContext: options.callContext,
      }
    ),
  });
  if (!placed.success) {
    console.warn(`[Engine] ${employeeId}: ${placed.error}; calling on Cartesia instead`);
    return null;
  }
  return { success: true, attemptId: placed.callId, voiceId: agent.voiceId, phoneNumberId: line?.phoneNumberId ?? null };
}

/**
 * The {{variables}} a call on our engine carries, the same a Cartesia call gets, for the agent as
 * it's live. `captureSynced` says whether its knowledge section has what to find out, when the
 * prompt given is without that section.
 */
function engineCallVariables(
  agent: { instructions: string; greeting: string | null; voiceId: string; captureSynced?: boolean },
  context: ResolvedContext,
  lead: { name: string; phone: string; reason?: string; leadId?: string; callContext?: string }
): Record<string, string> {
  const use = knowledgeUseOf({ instructions: agent.instructions, initialMessage: agent.greeting ?? "", voiceId: agent.voiceId });
  const captureSynced = agent.captureSynced ?? use.captureSynced;
  const brief = buildCallBrief(captureSynced ? { ...context, captureBriefing: "" } : context, lead);
  return toCartesiaVariables(brief, lead.leadId, lead.callContext, use.variables);
}

/**
 * What an incoming call on our engine (docs/10, E9) carries: what a lead call's does, for a caller
 * whose name and reason nobody knows yet.
 */
export function incomingCallVariables(
  agent: EngineAgent,
  context: ResolvedContext,
  caller: { phone: string; leadId: string }
): Record<string, string> {
  return engineCallVariables({ instructions: agent.instructions, greeting: agent.greeting, voiceId: agent.voice.id }, context, {
    name: "",
    phone: caller.phone,
    leadId: caller.leadId,
  });
}
