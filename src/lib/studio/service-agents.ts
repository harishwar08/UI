/**
 * The platform's own Cartesia agents, one per purpose in studio_service_agents (the phone-code
 * agent, the landing page's demo agent). Each is made the first time it's needed and shared by
 * every business. They get no webhook, so their calls never become leads, call records or charges.
 * A config change doesn't reach one already made: delete it in Cartesia and its row to remake it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { cartesiaStudioProvider } from "@/lib/studio/providers/cartesia";
import type { CompiledAgentConfig, StudioProvider } from "@/lib/studio/providers/types";

type AdminClient = SupabaseClient<Database>;

export type ServiceAgent = { name: string; description: string; config: () => Promise<CompiledAgentConfig> | CompiledAgentConfig };

export async function serviceAgentId(
  supabase: AdminClient,
  purpose: string,
  agent: ServiceAgent,
  provider: StudioProvider = cartesiaStudioProvider(supabase)
): Promise<string> {
  const read = async () => (await supabase.from("studio_service_agents").select("agent_id").eq("purpose", purpose).maybeSingle()).data?.agent_id;
  const existing = await read();
  if (existing) return existing;

  try {
    const made = await provider.createAgent({
      name: agent.name,
      description: agent.description,
      config: await agent.config(),
      webhookId: null,
      claim: async (agentId) => {
        const { error } = await supabase.from("studio_service_agents").insert({ purpose, agent_id: agentId });
        if (error) throw new Error(error.code === "23505" ? "made at the same time by another request" : error.message);
      },
    });
    return made.id;
  } catch (err) {
    // Another request made it first: use theirs.
    const made = await read();
    if (made) return made;
    throw err;
  }
}
