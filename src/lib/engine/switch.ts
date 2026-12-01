/**
 * Which agents take their calls on our own engine instead of Cartesia (docs/10, D3: one agent at
 * a time), and whether the engine can take one right now. agent_configs.runtime (phase 48) is the
 * switch, set with `npm run engine:switch`; before phase 48 it was ENGINE_AGENTS, a
 * comma-separated list of AI employee ids, still read on a database without the column.
 * Everything else stays on Cartesia, and an engine agent keeps its Cartesia copy as the backup.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { engineAgentName } from "@/lib/engine/dispatch";

type AdminClient = SupabaseClient<Database>;

export type Runtime = "cartesia" | "engine";

// A worker writes every 20 s (voice-agent/runtime/heartbeat.py); three missed in a row and it's gone.
const HEARTBEAT_FRESH_MS = 60_000;

export async function agentRuntime(supabase: AdminClient, employeeId: string | null | undefined): Promise<Runtime> {
  if (!employeeId) return "cartesia";
  const { data, error } = await supabase.from("agent_configs").select("runtime").eq("ai_employee_id", employeeId).maybeSingle();
  if (!error) return data?.runtime === "engine" ? "engine" : "cartesia";
  return engineAgentIds().has(employeeId) ? "engine" : "cartesia";
}

function engineAgentIds(): Set<string> {
  return new Set(
    (process.env.ENGINE_AGENTS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
  );
}

/**
 * Whether a worker wrote within the last minute and has a free line. A call sent to the engine
 * with no worker would wait in LiveKit until one starts, so without one it goes to Cartesia.
 * A database without phase 48 can't say, so the engine is tried, as before the check.
 *
 * With ENGINE_WAKES_ON_CALL=1 (LiveKit Cloud's hosted worker, which sleeps between calls and
 * wakes in 10–20 s when a call is dispatched), no fresh heartbeat means asleep, not gone, so the
 * call is sent to wake it; only awake workers that are all full send it to Cartesia. A worker
 * that fails to wake is caught by rescueUntakenEngineCalls (fallback.ts).
 */
export async function engineHasRoom(supabase: AdminClient): Promise<boolean> {
  const { data, error } = await supabase
    .from("engine_heartbeats")
    .select("calls, capacity")
    .eq("agent_name", engineAgentName())
    .gte("seen_at", new Date(Date.now() - HEARTBEAT_FRESH_MS).toISOString());
  if (error) return true;
  if (!data.length && process.env.ENGINE_WAKES_ON_CALL?.trim() === "1") return true;
  return data.some((worker) => worker.capacity > worker.calls);
}
