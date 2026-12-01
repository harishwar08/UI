/**
 * The agent our own voice engine (voice-agent/, docs/10) runs on a call: the same compiled
 * config a Cartesia agent gets, with the business's knowledge and pronunciations added the way a
 * publish adds them. Live calls run the version callers hear (ai_versions), so training and
 * publishing work exactly as they do on Cartesia; a test call can run the draft instead.
 *
 * The wire format is snake_case, like Cartesia's, since the engine reading it is Python.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { currentKnowledge } from "@/lib/cartesia/agent-knowledge";
import { mergeKnowledgeSection } from "@/lib/cartesia/knowledge-section";
import type { Database } from "@/lib/database.types";
import { visitsFromAnalysis, whatsappDuringCallOn } from "@/lib/studio/agent-actions";
import { welcomeInstruction, type AgentConfig, type StudioLanguage } from "@/lib/studio/agent-config";
import type { BackgroundSoundKey } from "@/lib/studio/background-sounds";
import { TEST_CALL_MINUTES } from "@/lib/studio/preview";
import { prepareAgent, readStudioAgent } from "@/lib/studio/publish";
import { listPronunciations, pronunciationDictionary } from "@/lib/studio/pronunciations";
import type { CompiledAgentConfig } from "@/lib/studio/providers/types";
import { liveVersion } from "@/lib/studio/versions";
import { wantsWhatsAppTool } from "@/lib/whatsapp/briefing";

type AdminClient = SupabaseClient<Database>;

/** Bump when a field changes meaning, so an older engine refuses the agent instead of misreading it. */
export const ENGINE_AGENT_VERSION = 1;

// Cartesia's agents have no length limit we set; ours ends a call that runs this long.
const DEFAULT_MAX_CALL_SECS = 600;

type Wording = { description: string | null; pre_tool_speech: "auto" | "force" | "off" };

export type EngineAgent = {
  version: typeof ENGINE_AGENT_VERSION;
  employee_id: string;
  business_id: string;
  name: string;
  /** The live version's number; null when this is the draft, for a test call. */
  version_number: number | null;
  /** The prompt with the knowledge section in it. {{variables}} are left for the engine to fill per call. */
  instructions: string;
  /** Said word for word when the call connects. Null with no greeting_instruction makes the agent wait for the caller to speak first. */
  greeting: string | null;
  /**
   * How to open the call, when the owner wrote the opening line as an instruction: the engine has
   * the model word it while the phone rings. An engine from before this field waits for the caller.
   */
  greeting_instruction: string | null;
  language: StudioLanguage;
  /** Languages the agent answers in when the caller speaks them (switchLanguages); empty keeps it to `language`. */
  extra_languages: StudioLanguage[];
  temperature: number;
  timezone: string;
  voice: { id: string; speed: number; volume: number; pronunciation_dictionary_id: string | null };
  /** One of the Studio's ambience loops (public/ambient), played under the call. */
  background: { key: BackgroundSoundKey; url: string; volume: number } | null;
  turn: { check_in_secs: number | null; end_call_secs: number; max_call_secs: number };
  actions: {
    end_call: boolean;
    keypad: boolean;
    wait: (Wording & { timeout_secs: number | null }) | null;
    voicemail: (Wording & { message: string | null }) | null;
    transfers: (Wording & { phone_number: string; condition: string })[];
    /** Documents that didn't fit in the prompt are looked up during the call (/api/engine/tools/knowledge). */
    knowledge_lookup: boolean;
    whatsapp: boolean;
  };
};

export type EngineAgentSource = "live" | "draft";

// The compiled prompt's "The time now is {{system__time}}." rule, which the worker fills per call.
const TIME_RULE = /^- The time now is \{\{system__time\}\}\.\r?\n?/m;

/**
 * The engine's copy of the prompt with the time moved to the very end. Model providers reuse a
 * prompt's unchanged beginning from one request to the next (prompt caching), and the time, which
 * changes every call, stopped that reuse wherever it sat: above the up-to-60k-character knowledge
 * section. Moved here rather than in compile.ts so the Studio's compiled prompt, its hash and the
 * Cartesia copy stay exactly as they are.
 */
export function withTimeLast(instructions: string): string {
  if (!TIME_RULE.test(instructions)) return instructions;
  return `${instructions.replace(TIME_RULE, "").trimEnd()}\n\n# The time now\nThe time now is {{system__time}}.`;
}

/**
 * The agent for a call. "live" is the published version and refuses an agent that was never
 * published; "draft" compiles the saved draft (or `draft`, for unsaved edits) and refuses one
 * that has errors. A Studio test call (`test`) has no transfers and runs five minutes at most, as
 * Cartesia's test copy did (preview.ts). It does send WhatsApp, to the owner's own number, so the
 * owner can hear and see the mid-call send work (send-campaign.ts lets a test send each time).
 */
export async function buildEngineAgent(
  supabase: AdminClient,
  employeeId: string,
  options: { source: EngineAgentSource; draft?: unknown; baseUrl: string; test?: boolean }
): Promise<EngineAgent | { error: string }> {
  let config: AgentConfig;
  let compiled: CompiledAgentConfig;
  let versionNumber: number | null = null;
  let agent: { row: { business_id: string }; employee: { name: string } };
  if (options.source === "live") {
    // The live version is already compiled, so the draft and training aren't read: only the
    // checks every Studio agent passes, read alongside the version.
    const [studio, live] = await Promise.all([readStudioAgent(supabase, employeeId), liveVersion(supabase, employeeId)]);
    if ("error" in studio) return studio;
    if (!live) return { error: "This agent hasn't gone live yet, so it can't take calls." };
    agent = studio;
    config = live.snapshot.config;
    compiled = live.snapshot.compiled;
    versionNumber = live.number;
  } else {
    const prepared = await prepareAgent(supabase, employeeId, options.draft);
    if ("error" in prepared) return prepared;
    if (prepared.compiled.errors.length) return { error: `The draft isn't ready: ${prepared.compiled.errors[0].message}` };
    agent = prepared;
    config = prepared.draft;
    compiled = prepared.compiled.config;
  }

  const businessId = agent.row.business_id;
  const employee = { id: employeeId, business_id: businessId };
  const whatsappDuringCall = whatsappDuringCallOn(config.actions);
  // None of these waits on another, so they're read together.
  const [knowledge, whatsapp, dictionaryId] = await Promise.all([
    // The engine always has the lookup and the WhatsApp send (/api/engine/tools/), with or without Cartesia's tools.
    currentKnowledge(supabase, employee, {
      whatsappDuringCall,
      calendarVisits: visitsFromAnalysis(config.actions),
      lookupTool: true,
      whatsappTool: true,
    }).catch((err: Error) => ({ error: `Couldn't read the knowledge base: ${err.message}` })),
    wantsWhatsAppTool(supabase, employee, whatsappDuringCall).catch(() => false),
    // A dictionary that can't be read or made only costs how a few words sound.
    dictionaryFor(supabase, businessId).catch(() => null),
  ]);
  if ("error" in knowledge) return knowledge;

  const tools = compiled.system_tools;
  const background = config.voice.background;
  return {
    version: ENGINE_AGENT_VERSION,
    employee_id: employeeId,
    business_id: businessId,
    name: agent.employee.name,
    version_number: versionNumber,
    instructions: withTimeLast(mergeKnowledgeSection(compiled.instructions, knowledge.text)),
    greeting: compiled.initial_message,
    greeting_instruction: welcomeInstruction(config.script) || null,
    language: compiled.language.primary,
    // From the config, not the compiled Cartesia copy, which keeps a Telugu agent to Telugu.
    extra_languages: config.languages.extra,
    temperature: compiled.model.temperature,
    timezone: compiled.timezone,
    voice: {
      id: compiled.audio.output.voice_id,
      speed: compiled.audio.output.speed,
      volume: compiled.audio.output.volume,
      pronunciation_dictionary_id: dictionaryId,
    },
    background:
      background.sound === "none" ? null : { key: background.sound, url: `${options.baseUrl}/ambient/${background.sound}.mp3`, volume: background.volume },
    turn: {
      check_in_secs: compiled.turn.inactivity_check_in_secs,
      end_call_secs: compiled.turn.inactivity_end_call_secs,
      max_call_secs: options.test ? Math.min(maxCallSecs(), TEST_CALL_MINUTES * 60) : maxCallSecs(),
    },
    actions: {
      end_call: tools.end_call !== null,
      keypad: tools.send_dtmf !== null,
      wait: tools.skip_turn ? { description: tools.skip_turn.description, pre_tool_speech: tools.skip_turn.pre_tool_speech, timeout_secs: tools.skip_turn.wait_timeout_secs } : null,
      voicemail: tools.voicemail_detection,
      transfers: (options.test ? [] : (tools.transfer_to_number?.transfers ?? [])).map((t) => ({
        phone_number: t.destination.phone_number,
        condition: t.condition,
        description: tools.transfer_to_number!.description,
        pre_tool_speech: tools.transfer_to_number!.pre_tool_speech,
      })),
      knowledge_lookup: knowledge.lookup,
      whatsapp,
    },
  };
}

/**
 * What placing a lead call on the engine needs from the live agent: its voice (what the call is
 * priced by) and the prompt and opening line that say which knowledge variables it reads. The
 * worker builds the whole agent (buildEngineAgent) as it takes the call, so this reads only the
 * live version. The prompt here is without the knowledge section, which the caller allows for.
 */
export async function liveEngineCallAgent(
  supabase: AdminClient,
  employeeId: string
): Promise<{ instructions: string; greeting: string | null; voiceId: string } | { error: string }> {
  const live = await liveVersion(supabase, employeeId);
  if (!live) return { error: "This agent hasn't gone live yet, so it can't take calls." };
  const compiled = live.snapshot.compiled;
  return { instructions: compiled.instructions, greeting: compiled.initial_message, voiceId: compiled.audio.output.voice_id };
}

/** The business's pronunciation dictionary on Cartesia, made the way a publish makes it. */
async function dictionaryFor(supabase: AdminClient, businessId: string): Promise<string | null> {
  const items = await listPronunciations(supabase, businessId);
  if (!items) return null;
  return pronunciationDictionary(supabase, businessId, items.map(({ word, sayAs }) => ({ word, sayAs })));
}

function maxCallSecs(): number {
  const configured = Number(process.env.ENGINE_MAX_CALL_SECS);
  return Number.isFinite(configured) && configured >= 60 ? Math.round(configured) : DEFAULT_MAX_CALL_SECS;
}
