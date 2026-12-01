/**
 * One writer at a time per Cartesia agent, across every server instance. The knowledge sync and a
 * Studio publish both read an agent's prompt and tools and write them back whole. Without this,
 * one could put back what the other had just replaced (phase 35 migration).
 */

import { randomUUID } from "crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { isMissingFunction } from "@/lib/supabase/rpc";

type AdminClient = SupabaseClient<Database>;

// Longer than the slowest write: a few Cartesia calls of up to 15 seconds each.
const LEASE_SECONDS = 120;
const WAIT_MS = 20_000;
const RETRY_MS = 500;

/** Runs `task` while holding the agent's lease, waiting up to `waitMs` for another writer to finish. */
export async function withAgentLease<T>(
  supabase: AdminClient,
  agentId: string,
  task: () => Promise<T>,
  options: { waitMs?: number; retryMs?: number } = {}
): Promise<T> {
  const holder = randomUUID();
  const giveUpAt = Date.now() + (options.waitMs ?? WAIT_MS);
  for (;;) {
    const { data, error } = await supabase.rpc("take_agent_write_lease", { p_agent_id: agentId, p_holder: holder, p_seconds: LEASE_SECONDS });
    // Until the phase 35 migration is pushed there is no lease to take.
    if (isMissingFunction(error)) {
      console.warn(`[Agent lease] phase 35 isn't applied, so ${agentId} is written without a lease`);
      return task();
    }
    if (error) throw new Error(`Couldn't check whether anything else is saving this agent: ${error.message}`);
    if (data === true) break;
    if (Date.now() >= giveUpAt) throw new Error("Another change to this agent is still being saved. Try again in a moment.");
    await new Promise((resolve) => setTimeout(resolve, options.retryMs ?? RETRY_MS));
  }

  try {
    return await task();
  } finally {
    const { error } = await supabase.from("agent_write_leases").delete().eq("agent_id", agentId).eq("holder", holder);
    // A lease left behind runs out by itself.
    if (error) console.warn(`[Agent lease] couldn't release ${agentId}: ${error.message}`);
  }
}
