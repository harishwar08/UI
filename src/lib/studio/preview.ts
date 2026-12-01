/**
 * The preview agent: a second Cartesia agent per Studio agent that test calls and talks in the
 * browser (talk.ts) go through, so an owner can try unsaved edits while callers keep hearing the published
 * version. It is created the first time it's needed and updated with the draft before each test.
 * It never gets a phone number, campaigns or our webhook, and carries no tools that act for real:
 * no WhatsApp, and no transfers, so a free test call can't be put through to a person and run on.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { withAgentLease } from "@/lib/cartesia/agent-lease";
import { currentKnowledgeSection } from "@/lib/cartesia/agent-knowledge";
import { mergeKnowledgeSection } from "@/lib/cartesia/knowledge-section";
import type { Database } from "@/lib/database.types";
import { visitsFromAnalysis } from "@/lib/studio/agent-actions";
import type { AgentConfig } from "@/lib/studio/agent-config";
import { compileAgent, fillSampleValues, type CompileIssue } from "@/lib/studio/compile";
import { cartesiaStudioProvider, CartesiaStudioError } from "@/lib/studio/providers/cartesia";
import type { CompiledAgentConfig, StudioProvider } from "@/lib/studio/providers/types";
import { pronunciationDictionary } from "@/lib/studio/pronunciations";
import { prepareAgent, publishedVoiceId, withDictionary } from "@/lib/studio/publish";
import { voiceAllowed, voiceProblem } from "@/lib/studio/voice-access";

type AdminClient = SupabaseClient<Database>;

export const TEST_CALL_MINUTES = 5;

/**
 * The draft as a test copy: told to keep the call within five minutes (Cartesia has no hard limit
 * to set), with the knowledge a publish adds and no tools, so a test can't send a real WhatsApp.
 */
export function testCopy(config: AgentConfig): AgentConfig {
  return { ...config, behaviour: { ...config.behaviour, maxCallMinutes: Math.min(config.behaviour.maxCallMinutes, TEST_CALL_MINUTES) } };
}

export function previewConfig(compiled: CompiledAgentConfig, knowledge: string | null): CompiledAgentConfig {
  return {
    ...compiled,
    instructions: mergeKnowledgeSection(compiled.instructions, knowledge),
    tools: [],
    system_tools: { ...compiled.system_tools, transfer_to_number: null },
  };
}

/** The test copy with `samples` written into its words, for a talk in the browser (talk.ts). */
export function withSamplesFilled(config: CompiledAgentConfig, samples: Record<string, string>): CompiledAgentConfig {
  return {
    ...config,
    instructions: fillSampleValues(config.instructions, samples),
    initial_message: config.initial_message === null ? null : fillSampleValues(config.initial_message, samples),
    dynamic_variable_placeholders: {},
  };
}

/**
 * Writes `draft` (the editor's unsaved edits, or the saved draft) to the agent's preview agent, creating it if needed.
 * With `samples`, the {{placeholders}} are filled into the copy itself: a talk in the browser can't
 * send a call's variables, and Cartesia refuses a greeting with one left empty. A test call's next
 * sync puts them back. Answers with the voice put on the copy too, which a test call is priced by.
 */
export async function syncPreviewAgent(
  supabase: AdminClient,
  employeeId: string,
  draft: unknown,
  provider: StudioProvider = cartesiaStudioProvider(supabase),
  samples?: Record<string, string>
): Promise<{ agentId: string; voiceId: string } | { error: string; errors?: CompileIssue[] }> {
  const prepared = await prepareAgent(supabase, employeeId, draft);
  if ("error" in prepared) return { error: prepared.error };
  const { row, employee, business, training, verifiedNumbers, transfersLive, pronunciations } = prepared;
  const voiceId = prepared.draft.voice.voiceId;
  const compiled = compileAgent({ config: testCopy(prepared.draft), business, training, verifiedNumbers, transfersLive, pronunciations });
  if (compiled.errors.length) return { error: "Fix the problems shown first.", errors: compiled.errors };
  const voice = await voiceAllowed(supabase, row.business_id, voiceId, { already: publishedVoiceId(row) });
  if (!voice.ok) return { error: voiceProblem(voice) };
  // A test call should say the business's words as its calls will.
  if (prepared.pronunciationsUnread) return { error: "Couldn't read how your words are said just now. Try again in a moment." };

  let config: CompiledAgentConfig;
  try {
    // A test copy has no tools: it can't send WhatsApp or look documents up.
    config = previewConfig(
      compiled.config,
      await currentKnowledgeSection(supabase, employee, { whatsappDuringCall: false, calendarVisits: visitsFromAnalysis(prepared.draft.actions), lookupTool: false })
    );
  } catch (err) {
    return { error: `Couldn't read the knowledge base: ${(err as Error).message}` };
  }
  try {
    config = withDictionary(config, await pronunciationDictionary(supabase, row.business_id, pronunciations));
  } catch (err) {
    return { error: `${(err as Error).message}. Try again in a moment.` };
  }
  if (samples) config = withSamplesFilled(config, samples);

  const existing = row.preview_agent_id;
  if (existing) {
    try {
      await withAgentLease(supabase, existing, () => provider.updateAgent(existing, config, null, null));
      return { agentId: existing, voiceId };
    } catch (err) {
      if (!(err instanceof CartesiaStudioError && err.status === 404)) return { error: `Couldn't update the test copy: ${(err as Error).message}` };
      // Removed in Cartesia: forget it and make a new one.
      await supabase.from("agent_configs").update({ preview_agent_id: null }).eq("ai_employee_id", employeeId).eq("preview_agent_id", existing);
    }
  }

  try {
    const agent = await provider.createAgent({
      name: `${business.name} · ${employee.name} · test`,
      description: "Test copy of a Studio agent, for the owner's test calls. It has no number and takes no real calls.",
      config,
      webhookId: null,
      claim: async (agentId) => {
        const { data, error } = await supabase
          .from("agent_configs")
          .update({ preview_agent_id: agentId })
          .eq("ai_employee_id", employeeId)
          .is("preview_agent_id", null)
          .select("ai_employee_id");
        if (error) throw new Error(`Couldn't record the test copy: ${error.message}`);
        if (!data?.length) throw new Error("Another test made this agent's test copy first. Try again.");
      },
    });
    return { agentId: agent.id, voiceId };
  } catch (err) {
    return { error: `Couldn't make the test copy: ${(err as Error).message}` };
  }
}
