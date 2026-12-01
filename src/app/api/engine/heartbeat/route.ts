import { NextResponse } from "next/server";

import { engineAuthorized } from "@/lib/engine/auth";
import { createAdminClient } from "@/lib/supabase/admin";

// Rows of workers long gone; a fresh one is all engineHasRoom reads.
const KEEP_MS = 24 * 3_600_000;

/**
 * A running engine worker saying it's alive, every 20 s (voice-agent/runtime/heartbeat.py), with how many
 * calls it's on and how many it can take. A worker shutting down sends `stopping`, so calls go to
 * Cartesia straight away rather than after a minute.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 200) : null);
  const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : 0);
  const workerId = text(body?.worker_id);
  const agentName = text(body?.agent_name);
  if (!workerId || !agentName) return NextResponse.json({ error: "That isn't a heartbeat." }, { status: 400 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "The database isn't configured." }, { status: 503 });

  if (body?.stopping === true) {
    await supabase.from("engine_heartbeats").delete().eq("worker_id", workerId);
    return NextResponse.json({ received: true });
  }

  const now = new Date();
  const { error } = await supabase.from("engine_heartbeats").upsert({
    worker_id: workerId,
    agent_name: agentName,
    host: text(body?.host),
    calls: count(body?.calls),
    capacity: count(body?.capacity),
    started_at: text(body?.started_at) ?? now.toISOString(),
    seen_at: now.toISOString(),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await supabase.from("engine_heartbeats").delete().lt("seen_at", new Date(now.getTime() - KEEP_MS).toISOString());
  return NextResponse.json({ received: true });
}
