/**
 * What compileAgent() produces and what a voice provider takes. The shape is Cartesia's
 * managed-agent config, the only runtime today (fixtures in scripts/fixtures/cartesia/); the
 * LiveKit engine (Studio S6) will implement StudioProvider and read the same fields.
 */

import type { StudioLanguage } from "@/lib/studio/agent-config";

// {} turns a tool on with Cartesia's default wording, which it stores as { description: null,
// pre_tool_speech: "auto" }; null turns it off. The others are sent whole, since a field left
// out keeps whatever the agent had before (fixture scripts/fixtures/cartesia/agent-system-tools.json).
type DefaultTool = Record<string, never> | null;
// "force" makes the agent say something before it acts, such as "connecting you now".
type Wording = { description: string | null; pre_tool_speech: "auto" | "force" | "off" };

export type TransferDestination = { destination: { type: "phone"; phone_number: string }; condition: string };

export type CompiledSystemTools = {
  end_call: DefaultTool;
  send_dtmf: DefaultTool;
  // How long a caller who asked for a moment gets before the agent checks in; null keeps the usual timing.
  skip_turn: (Wording & { wait_timeout_secs: number | null }) | null;
  // Said before hanging up on voicemail; null hangs up without a message.
  voicemail_detection: (Wording & { message: string | null }) | null;
  transfer_to_number: (Wording & { transfers: TransferDestination[] }) | null;
};

export type CompiledAgentConfig = {
  instructions: string;
  // null makes the agent wait for the caller to speak first.
  initial_message: string | null;
  model: { id: string; fallback_strategy: { type: "auto" }; temperature: number; max_output_tokens: null };
  language: { primary: StudioLanguage; additional: { code: StudioLanguage }[] };
  audio: {
    input: { noise_suppression: "auto"; keyterms: string[] };
    output: {
      voice_id: string;
      speed: number;
      volume: number;
      // Both are always sent, null to clear, since Cartesia keeps a field left out.
      pronunciation_dictionary_id: string | null;
      background_sound: { file_id: string; volume: number } | null;
    };
  };
  tools: { id: string }[];
  system_tools: CompiledSystemTools;
  timezone: string;
  turn: { inactivity_check_in_secs: number | null; inactivity_end_call_secs: number };
  // Sample values for the provider's own test calls; real calls never use them.
  dynamic_variable_placeholders: Record<string, string>;
  speculative_generation: boolean;
  prompt_optimization: boolean;
};

export type ProviderAgent = {
  id: string;
  name: string;
  config: Record<string, unknown>;
  version: { id: string; description: string | null; createdAt: string };
};

export type ProviderVersion = { id: string; description: string | null; createdAt: string; config: Record<string, unknown> };

/**
 * A voice runtime the Studio writes agents to. Writes only ever reach agents the platform
 * created: an implementation checks agent_configs before every update or delete.
 */
export interface StudioProvider {
  /**
   * Creates an agent, then runs `claim` to record it as the platform's. If the claim throws,
   * the new agent is deleted again, so no agent is left that nothing owns.
   */
  createAgent(input: {
    name: string;
    description: string;
    config: CompiledAgentConfig;
    webhookId: string | null;
    claim: (agentId: string) => Promise<void>;
  }): Promise<ProviderAgent>;
  /** A null description saves no named version: Cartesia refuses one when nothing changed, which a test copy often is. */
  updateAgent(agentId: string, config: CompiledAgentConfig, versionDescription: string | null, webhookId: string | null): Promise<ProviderAgent>;
  getAgent(agentId: string): Promise<ProviderAgent>;
  listVersions(agentId: string, options?: { limit?: number; startingAfter?: string }): Promise<{ versions: ProviderVersion[]; hasMore: boolean }>;
  deleteAgent(agentId: string): Promise<void>;
}
