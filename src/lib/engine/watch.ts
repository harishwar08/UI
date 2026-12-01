/**
 * Emails us when the hosted engine lets calls down (docs/10, E5), from the minute tick. Two signs:
 *   - engine calls went out on Cartesia instead (fallback.ts notes each one here), any time of day;
 *   - in heartbeat mode, no worker has reported for 2 minutes during working hours while an agent
 *     is on the engine. With ENGINE_WAKES_ON_CALL=1 (LiveKit's free plan, where the worker sleeps
 *     between calls) silence is normal, so only the first sign counts.
 * At most one email an hour; each names every moved call since the last one. Needs
 * ENGINE_ALERT_EMAIL and RESEND_API_KEY, and phase 49 (engine_events); without them it does nothing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { engineAgentName } from "@/lib/engine/dispatch";
import { SITE_NAME } from "@/landing/content";

type AdminClient = SupabaseClient<Database>;

const ALERT_EVERY_MS = 60 * 60_000;
const SILENT_AFTER_MS = 2 * 60_000;
// Working hours in India, when callbacks and campaigns run: 9 am to 9 pm.
const WORK_START_HOUR = 9;
const WORK_END_HOUR = 21;
const IST_OFFSET_MS = 5.5 * 60 * 60_000;

/** Records an engine call that went out on Cartesia, for the next alert. Never throws. */
export async function noteMovedToCartesia(supabase: AdminClient, attemptId: string, reason: string): Promise<void> {
  const { error } = await supabase.from("engine_events").insert({ kind: "moved_to_cartesia", attempt_id: attemptId, detail: reason.slice(0, 500) });
  if (error) console.error(`[Engine watch] couldn't note ${attemptId}: ${error.message}`);
}

/** Answers what it emailed about, or null. */
export async function watchEngine(supabase: AdminClient, now = Date.now()): Promise<string | null> {
  const to = process.env.ENGINE_ALERT_EMAIL?.trim();
  const key = process.env.RESEND_API_KEY?.trim();
  if (!to || !key) return null;

  const { data: last, error } = await supabase
    .from("engine_events")
    .select("created_at")
    .eq("kind", "alert_sent")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return null;
  const lastAlert = last[0] ? Date.parse(last[0].created_at) : 0;
  if (now - lastAlert < ALERT_EVERY_MS) return null;

  const { data: moved } = await supabase
    .from("engine_events")
    .select("attempt_id, detail, created_at")
    .eq("kind", "moved_to_cartesia")
    .gt("created_at", new Date(Math.max(lastAlert, now - ALERT_EVERY_MS)).toISOString())
    .order("created_at", { ascending: true })
    .limit(50);

  let subject: string | null = null;
  let lines: string[] = [];
  if (moved?.length) {
    subject = `${moved.length} engine call${moved.length === 1 ? "" : "s"} went out on Cartesia instead`;
    lines = [
      "The engine didn't take these calls, so Cartesia placed them (the leads were still called):",
      ...moved.map((m) => `${istTime(Date.parse(m.created_at))}  ${m.attempt_id ?? "?"}  ${m.detail ?? ""}`),
      "",
      "Check the worker: lk agent status / lk agent logs in voice-agent/.",
    ];
  } else if (process.env.ENGINE_WAKES_ON_CALL?.trim() !== "1" && inWorkingHours(now) && (await anyEngineAgent(supabase))) {
    const seen = await lastHeartbeat(supabase);
    if (seen === null || now - seen > SILENT_AFTER_MS) {
      subject = "The voice engine has stopped reporting";
      lines = [
        seen === null ? "No engine worker is reporting at all." : `The last engine worker reported at ${istTime(seen)}.`,
        "Calls for engine agents are going out on Cartesia meanwhile.",
        "",
        "Check the worker: lk agent status / lk agent logs in voice-agent/.",
      ];
    }
  }
  if (!subject) return null;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESULTS_FROM_EMAIL?.trim() || `${SITE_NAME} <onboarding@resend.dev>`,
      to: [to],
      subject: `[${SITE_NAME} engine] ${subject}`,
      text: lines.join("\n"),
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch((err: Error) => err);
  if (res instanceof Error || !res.ok) {
    console.error(`[Engine watch] alert email failed: ${res instanceof Error ? res.message : `${res.status} ${await res.text()}`}`);
    return null;
  }
  await supabase.from("engine_events").insert({ kind: "alert_sent", detail: subject });
  return subject;
}

function inWorkingHours(now: number): boolean {
  const hour = new Date(now + IST_OFFSET_MS).getUTCHours();
  return hour >= WORK_START_HOUR && hour < WORK_END_HOUR;
}

function istTime(ms: number): string {
  return `${new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ")} IST`;
}

async function anyEngineAgent(supabase: AdminClient): Promise<boolean> {
  const { count, error } = await supabase.from("agent_configs").select("ai_employee_id", { count: "exact", head: true }).eq("runtime", "engine");
  if (!error) return (count ?? 0) > 0;
  return Boolean(process.env.ENGINE_AGENTS?.trim());
}

async function lastHeartbeat(supabase: AdminClient): Promise<number | null> {
  const { data } = await supabase
    .from("engine_heartbeats")
    .select("seen_at")
    .eq("agent_name", engineAgentName())
    .order("seen_at", { ascending: false })
    .limit(1);
  return data?.[0] ? Date.parse(data[0].seen_at) : null;
}
