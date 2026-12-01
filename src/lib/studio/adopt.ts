/**
 * Bringing an agent made before the Studio into it. Its live prompt, opening line, voice and
 * timers become a Studio draft, so its owner edits and publishes it like any other agent. The
 * draft points at the same Cartesia agent, so a publish updates it in place and its phone
 * number keeps working. Nothing changes on calls until the owner publishes.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import { mergeKnowledgeSection } from "@/lib/cartesia/knowledge-section";
import type { Database } from "@/lib/database.types";
import { LIMITS, sanitizeAgentConfig, type AgentConfig } from "@/lib/studio/agent-config";
import { BACKGROUND_SOUNDS } from "@/lib/studio/background-sounds";
import { keepAdoptedNumbers } from "@/lib/studio/transfer-numbers";
import { transferNumber } from "@/lib/studio/transfer-rules";

type AdminClient = SupabaseClient<Database>;

/** The parts of a Cartesia agent's config the Studio has a place for. */
export type LiveAgentConfig = {
  instructions?: unknown;
  initial_message?: unknown;
  language?: { primary?: unknown; additional?: { code?: unknown }[] };
  audio?: { output?: { voice_id?: unknown; speed?: unknown; volume?: unknown; background_sound?: { file_id?: unknown; volume?: unknown } | null } };
  model?: { temperature?: unknown };
  turn?: { inactivity_check_in_secs?: unknown; inactivity_end_call_secs?: unknown };
  system_tools?: {
    end_call?: unknown;
    send_dtmf?: unknown;
    skip_turn?: unknown;
    voicemail_detection?: { message?: unknown } | null;
    transfer_to_number?: { transfers?: { destination?: { type?: unknown; phone_number?: unknown }; condition?: unknown }[] } | null;
  };
  timezone?: unknown;
};

/** The live agent's own script: its prompt without the platform's knowledge section. */
function ownScript(live: LiveAgentConfig): string {
  const raw = typeof live.instructions === "string" ? live.instructions.replace(/\r\n?/g, "\n") : "";
  // The knowledge section is the platform's, written below the owner's script; it isn't part of it.
  return mergeKnowledgeSection(raw, null).trim();
}

/** The script as the draft's "about" holds it. The prompt's own headings sit under the Studio's "# Who you are", so they move down two levels. */
export function liveScript(live: LiveAgentConfig): string {
  return ownScript(live).replace(/^(#{1,4}) /gm, "##$1 ");
}

/** A Studio draft that says what the live agent says today. */
export function draftFromLiveAgent(employeeName: string, live: LiveAgentConfig): AgentConfig {
  const script = ownScript(live);
  const about = liveScript(live);
  // The prompt usually names the agent ("You're Priya, ..."); the Studio's intro should agree.
  const persona = script.slice(0, 600).match(/\bYou(?:'re| are) ([A-Z][\p{L}]+)\b/u)?.[1];
  const welcome = typeof live.initial_message === "string" ? live.initial_message.trim().replace(/^"([\s\S]*)"$/, "$1").trim() : "";
  const output = live.audio?.output ?? {};
  const checkIn = live.turn?.inactivity_check_in_secs;
  const tools = live.system_tools ?? {};
  // Transfers to a phone number come across; SIP addresses have no place in the Studio.
  const transfers = (tools.transfer_to_number?.transfers ?? [])
    .filter((t) => t?.destination?.type === "phone" && typeof t.destination.phone_number === "string")
    .map((t) => ({ number: t.destination!.phone_number as string, when: typeof t.condition === "string" ? t.condition : "" }));
  const voicemail = tools.voicemail_detection;

  return sanitizeAgentConfig({
    identity: { name: persona ?? employeeName, about },
    languages: { main: live.language?.primary, extra: (live.language?.additional ?? []).map((l) => l?.code) },
    script: { welcome, steps: [] },
    voice: {
      voiceId: output.voice_id,
      speed: output.speed ?? 1,
      volume: output.volume ?? 1,
      // Only one of the platform's own sounds comes across; any other plays nothing once published.
      background: {
        sound: BACKGROUND_SOUNDS.find((s) => s.fileId && s.fileId === output.background_sound?.file_id)?.key ?? "none",
        volume: output.background_sound?.volume,
      },
    },
    behaviour: {
      temperature: live.model?.temperature,
      timezone: live.timezone,
      // Cartesia's null means no check-in, which the Studio writes as 0.
      checkInAfterSeconds: checkIn === null ? 0 : checkIn,
      endAfterSilenceSeconds: live.turn?.inactivity_end_call_secs,
    },
    actions: {
      enabled: true,
      endCall: tools.end_call != null,
      transfer: { enabled: transfers.length > 0, rules: transfers },
      voicemail: { enabled: voicemail != null, message: typeof voicemail?.message === "string" ? voicemail.message : "" },
      wait: tools.skip_turn != null,
      keypad: tools.send_dtmf != null,
    },
  });
}

/**
 * Why the Studio can't hold the live agent's actions as they are, or null. Its first publish would
 * put a cut-down set on calls, so the owner hears it before anything is brought in.
 */
export function actionsTooBig(live: LiveAgentConfig): string | null {
  const tools = live.system_tools ?? {};
  const transfers = tools.transfer_to_number?.transfers ?? [];
  // A SIP address has no place in the Studio, and the first publish would stop calls going to it.
  if (transfers.some((t) => t?.destination?.type !== "phone" || typeof t.destination.phone_number !== "string")) {
    return "This agent transfers calls to an address that isn't a phone number, which the Studio can't hold. Create a new agent in the Studio instead.";
  }
  if (transfers.length > LIMITS.transferRules) {
    return `This agent transfers calls to ${transfers.length} numbers, and the Studio holds up to ${LIMITS.transferRules}. Create a new agent in the Studio instead.`;
  }
  if (transfers.some((t) => typeof t.condition === "string" && t.condition.trim().length > LIMITS.transferWhen)) {
    return `One of this agent's transfers says when to transfer in more than ${LIMITS.transferWhen} characters, which the Studio can't hold. Create a new agent in the Studio instead.`;
  }
  const message = tools.voicemail_detection?.message;
  if (typeof message === "string" && message.trim().length > LIMITS.voicemailMessage) {
    return `This agent's voicemail message is longer than the ${LIMITS.voicemailMessage} characters the Studio holds. Create a new agent in the Studio instead.`;
  }
  return null;
}

/** The live agent's config, or null when Cartesia has no such agent on our account. */
async function readLiveAgent(agentId: string): Promise<LiveAgentConfig | null> {
  const res = await fetch(`${CARTESIA_API}/v1/agents/${encodeURIComponent(agentId)}`, {
    headers: cartesiaHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cartesia answered ${res.status} when reading the agent`);
  const body = await res.json().catch(() => null);
  return body?.config && typeof body.config === "object" ? (body.config as LiveAgentConfig) : null;
}

export type AdoptResult = { ok: true; imported: boolean } | { ok: false; error: string };

/**
 * Gives an AI employee a Studio config if it has none. Safe to call again: an agent already in
 * the Studio is left as it is. Callers check the user may manage the employee's business.
 */
export async function adoptAgent(supabase: AdminClient, employeeId: string, userId: string | null): Promise<AdoptResult> {
  const { data: existing } = await supabase.from("agent_configs").select("ai_employee_id").eq("ai_employee_id", employeeId).maybeSingle();
  if (existing) return { ok: true, imported: false };

  const { data: employee } = await supabase.from("ai_employees").select("id, name, business_id, cartesia_agent_id").eq("id", employeeId).maybeSingle();
  if (!employee) return { ok: false, error: "That agent wasn't found." };

  let draft = sanitizeAgentConfig({ identity: { name: employee.name } });
  let providerAgentId: string | null = null;
  if (employee.cartesia_agent_id) {
    // A publish would change the calls of every employee on this agent, not just this one's.
    const { data: sharing } = await supabase.from("ai_employees").select("id").eq("cartesia_agent_id", employee.cartesia_agent_id).neq("id", employee.id).limit(1);
    if (sharing?.length) return { ok: false, error: "This agent shares its voice agent with another agent, so it can't be edited on its own yet." };

    let live: LiveAgentConfig | null;
    try {
      live = await readLiveAgent(employee.cartesia_agent_id);
    } catch (err) {
      // Better to try again than to start the owner on a blank draft of a working agent.
      return { ok: false, error: `Couldn't read this agent's current setup (${(err as Error).message}). Try again in a moment.` };
    }
    // The draft would cut a longer script short, and the first publish would put the cut one on calls.
    const length = live ? liveScript(live).length : 0;
    if (length > LIMITS.about) {
      return {
        ok: false,
        error: `This agent's script is ${length.toLocaleString("en-IN")} characters, and the Studio holds up to ${LIMITS.about.toLocaleString("en-IN")}. Create a new agent with a shorter script instead.`,
      };
    }
    const tooBig = live ? actionsTooBig(live) : null;
    if (tooBig) return { ok: false, error: tooBig };
    // An agent Cartesia doesn't have starts fresh; its first publish creates a new one.
    if (live) {
      draft = draftFromLiveAgent(employee.name, live);
      providerAgentId = employee.cartesia_agent_id;
    }
  }

  // Numbers the platform already had this agent transfer to stay checked, so its first publish keeps
  // them. Saved before the agent comes in, so a failure leaves nothing half brought in.
  const numbers = draft.actions.transfer.rules.map((rule) => transferNumber(rule.number)).filter((n): n is string => n !== null);
  if (numbers.length && !(await keepAdoptedNumbers(supabase, employee.business_id, numbers))) {
    return { ok: false, error: "Couldn't bring this agent's transfer numbers in just now. Try again in a moment." };
  }

  const { error } = await supabase.from("agent_configs").insert({
    ai_employee_id: employee.id,
    business_id: employee.business_id,
    draft,
    draft_revision: 1,
    provider_agent_id: providerAgentId,
    owned_by_platform: true,
    updated_by: userId,
  });
  if (error) {
    // Two tabs opening it at once: the other one imported it.
    const { data: again } = await supabase.from("agent_configs").select("ai_employee_id").eq("ai_employee_id", employeeId).maybeSingle();
    return again ? { ok: true, imported: false } : { ok: false, error: `Couldn't bring this agent into the Studio: ${error.message}` };
  }
  return { ok: true, imported: true };
}
