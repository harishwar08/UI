import type { SupabaseClient } from "@supabase/supabase-js";
import { AgentDispatchClient } from "livekit-server-sdk";

import { DEMO_AGENTS, DEMO_CALL_SECONDS, DEMO_CLOSING, demoCallInstructions, findDemoAgent, type DemoAgent } from "@/landing/demo-call/agents";
import { GUIDE_VOICE_ID } from "@/landing/voice-guide/speech";
import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders, placeCartesiaCall } from "@/lib/cartesia/client";
import { toCallResult, type CartesiaCall } from "@/lib/cartesia/webhook";
import type { Database, DemoCall } from "@/lib/database.types";
import { engineAgentName } from "@/lib/engine/dispatch";
import { engineHasRoom } from "@/lib/engine/switch";
import { COMPILE_LIMITS, STUDIO_MODEL_ID } from "@/lib/studio/compile";
import type { CompiledAgentConfig } from "@/lib/studio/providers/types";
import { serviceAgentId } from "@/lib/studio/service-agents";

/**
 * Demo calls run on our own engine (docs/10, E8) whenever a worker has room: the job brings the
 * agent's greeting, script and closing line, the worker rings the visitor through the Vobiz
 * number, says the closing line exactly a minute after the answer, hangs up, and writes how it
 * went to demo_calls itself (voice-agent/runtime/demo_calls.py).
 *
 * Otherwise, or when no worker takes the job within DEMO_UNTAKEN_MS, they run on Cartesia: one
 * platform agent whose words arrive with each call as variables. Cartesia can't cut a call off at
 * a set time, so that agent says the closing line and hangs up after a few replies (agents.ts),
 * and hangs up on silence. Whichever side dials first takes the row from "queued", so a visitor
 * is never rung twice.
 */

type AdminClient = SupabaseClient<Database>;

const DEMO_AGENT = "demo_call";

export function demoCallsConfigured(): boolean {
  return Boolean(process.env.CARTESIA_API_KEY?.trim() && process.env.CARTESIA_FROM_NUMBER_ID?.trim());
}

/** Indian mobile numbers only (the Vobiz number calls within India), as +91XXXXXXXXXX. */
export function normalizeIndianMobile(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let digits = input.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

/**
 * The engine's room for a demo, and the placeholder until Cartesia gives a call id; demo_calls.room
 * must be unique. A row whose room still has it is on the engine, or not yet placed.
 */
export function demoRoomName(callId: string): string {
  return `demo-${callId}`;
}

// A demo no worker took by now goes to Cartesia. A sleeping hosted worker wakes in 10–20 s.
const DEMO_UNTAKEN_MS = 30_000;
// When the engine's closing line ends, after the answer. Hanging up takes ~3 s more, and Vobiz bills
// each started minute: ending the closing at 60 s ran demo-278544e5 to 63 s, a second billed minute.
const DEMO_CLOSING_ENDS_SECONDS = DEMO_CALL_SECONDS - 6;

/** What the worker reads from the job's metadata (the "demo" key switches it to demo mode). */
export type DemoCallJob = {
  phone_number: string;
  demo: {
    call_id: string;
    agent: string;
    greeting: string;
    instructions: string;
    closing: string;
    max_seconds: number;
    voice_id: string;
    /** Epoch ms. A worker that comes online later skips stale jobs rather than ring someone minutes late. */
    requested_at: number;
  };
};

function liveKit(): { url: string; key: string; secret: string } | null {
  const url = process.env.LIVEKIT_URL?.trim();
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  return url && key && secret ? { url, key, secret } : null;
}

/**
 * Sends the demo to our engine when a worker has room. False when it didn't go, and the caller
 * places it on Cartesia; the row stays "queued" until the worker takes it.
 */
export async function placeEngineDemoCall(supabase: AdminClient, call: { id: string; phone: string; agent: DemoAgent }): Promise<boolean> {
  const lk = liveKit();
  if (!lk || !(await engineHasRoom(supabase))) return false;
  const job: DemoCallJob = {
    phone_number: call.phone,
    demo: {
      call_id: call.id,
      agent: call.agent.id,
      greeting: call.agent.greeting,
      instructions: demoCallInstructions(call.agent, { timed: true }),
      closing: DEMO_CLOSING,
      max_seconds: DEMO_CLOSING_ENDS_SECONDS,
      voice_id: GUIDE_VOICE_ID,
      requested_at: Date.now(),
    },
  };
  try {
    await new AgentDispatchClient(lk.url, lk.key, lk.secret).createDispatch(demoRoomName(call.id), engineAgentName(), { metadata: JSON.stringify(job) });
    return true;
  } catch (err) {
    console.warn(`[demo-call] the engine couldn't take ${call.id}: ${(err as Error).message}; placing it on Cartesia`);
    return false;
  }
}

/**
 * A demo the engine didn't take in time goes out on Cartesia. The row is claimed from "queued"
 * first: the worker claims it the same way before dialling, so only one of them rings.
 */
async function moveDemoToCartesia(supabase: AdminClient, row: Pick<DemoCall, "id" | "phone" | "agent">): Promise<DemoCallUpdate> {
  const moving = `moving-${row.id}`;
  const { data: claimed } = await supabase
    .from("demo_calls")
    .update({ status: "dialling", room: moving })
    .eq("id", row.id)
    .eq("status", "queued")
    .eq("room", demoRoomName(row.id))
    .select("id");
  // The worker got there first.
  if (!claimed?.length) return { status: "dialling" };
  const lk = liveKit();
  if (lk) {
    await new AgentDispatchClient(lk.url, lk.key, lk.secret).deleteDispatch(demoRoomName(row.id), demoRoomName(row.id)).catch(() => {});
  }
  const agent = findDemoAgent(row.agent);
  try {
    if (!agent) throw new Error(`no demo agent "${row.agent}"`);
    const callId = await placeDemoCall(supabase, { phone: row.phone, agent });
    await supabase.from("demo_calls").update({ room: callId }).eq("id", row.id);
    console.info(`[demo-call] ${row.id} wasn't taken by the engine; moved to Cartesia as ${callId}`);
    return { status: "dialling" };
  } catch (err) {
    const update: DemoCallUpdate = { status: "failed", error: `no engine worker took it, and Cartesia: ${(err as Error).message}`.slice(0, 500) };
    await supabase.from("demo_calls").update(update).eq("id", row.id);
    return update;
  }
}

/** The demo agent's Cartesia config. Everything one demo says arrives with its call. */
export function demoAgentConfig(): CompiledAgentConfig {
  const sample = DEMO_AGENTS[0]!;
  return {
    instructions: "{{demo_instructions}}",
    initial_message: "{{demo_greeting}}",
    model: { id: STUDIO_MODEL_ID, fallback_strategy: { type: "auto" }, temperature: 0.5, max_output_tokens: null },
    language: { primary: "te", additional: [] },
    audio: {
      input: { noise_suppression: "auto", keyterms: [] },
      output: { voice_id: GUIDE_VOICE_ID, speed: 1, volume: 1, pronunciation_dictionary_id: null, background_sound: null },
    },
    tools: [],
    system_tools: { end_call: {}, send_dtmf: null, skip_turn: null, voicemail_detection: null, transfer_to_number: null },
    timezone: "Asia/Kolkata",
    // A silent line ends as soon as Cartesia allows, since nobody is holding the call to time.
    turn: { inactivity_check_in_secs: null, inactivity_end_call_secs: COMPILE_LIMITS.endCall.min },
    dynamic_variable_placeholders: { demo_greeting: sample.greeting, demo_instructions: demoCallInstructions(sample) },
    speculative_generation: true,
    prompt_optimization: true,
  };
}

/** The platform's demo agent in Cartesia, made the first time a demo is asked for. */
export function demoAgentId(supabase: AdminClient): Promise<string> {
  return serviceAgentId(supabase, DEMO_AGENT, {
    name: "Platform · demo calls",
    description: "The landing page's one-minute demo calls. Each call brings its own greeting and script. Made and used by the platform.",
    config: demoAgentConfig,
  });
}

/** Rings the visitor from the demo agent with the script of the agent they picked. The Cartesia call id. */
export async function placeDemoCall(supabase: AdminClient, call: { phone: string; agent: DemoAgent }): Promise<string> {
  const agentId = await demoAgentId(supabase);
  const placed = await placeCartesiaCall({
    toNumber: call.phone,
    agentId,
    variables: { demo_greeting: call.agent.greeting, demo_instructions: demoCallInstructions(call.agent) },
  });
  if (!placed.success) throw new Error(placed.error);
  return placed.callId;
}

export type DemoCallUpdate = Pick<DemoCall, "status"> & Partial<Pick<DemoCall, "seconds" | "answered_at" | "ended_at" | "error">>;

/** Where a Cartesia call has got to, in demo_calls' terms. Answered means Priya has spoken. */
export function demoCallUpdate(call: CartesiaCall): DemoCallUpdate {
  if (call.status === "completed" || call.status === "failed") {
    const result = toCallResult({ call });
    const ended = { ended_at: call.end_time ?? new Date().toISOString() };
    if (result.status === "connected") return { status: "ended", seconds: result.duration, ...ended };
    if (result.status === "busy" || result.status === "no_answer") return { status: result.status, ...ended };
    return { status: "failed", error: (result.failureReason ?? "Call failed").slice(0, 500), ...ended };
  }
  const answered = (call.transcript ?? []).some((t) => (t.role === "assistant" || t.role === "user") && t.text?.trim());
  return answered ? { status: "on_call" } : { status: "dialling" };
}

/**
 * Where a demo call has got to: a Cartesia call is read from Cartesia and saved; one on the engine
 * is written by the worker, unless nobody took it, when it moves to Cartesia. Null when there's
 * nothing new to say yet.
 */
export async function refreshDemoCall(
  supabase: AdminClient,
  row: Pick<DemoCall, "id" | "room" | "status" | "answered_at" | "created_at" | "phone" | "agent">
): Promise<DemoCallUpdate | null> {
  if (row.room === demoRoomName(row.id)) {
    const untaken = row.status === "queued" && Date.now() - Date.parse(row.created_at) > DEMO_UNTAKEN_MS;
    return untaken ? moveDemoToCartesia(supabase, row) : null;
  }
  // Being moved to Cartesia, which hasn't given its id yet.
  if (row.room.startsWith("moving-")) return null;
  const res = await fetch(`${CARTESIA_API}/agents/calls/${encodeURIComponent(row.room)}`, { headers: cartesiaHeaders(), cache: "no-store" });
  // Cartesia may not know the call for a moment after placing it.
  if (!res.ok) return null;
  const update = demoCallUpdate((await res.json()) as CartesiaCall);
  if (update.status === "on_call" && !row.answered_at) update.answered_at = new Date().toISOString();
  if (update.status !== row.status || update.answered_at) await supabase.from("demo_calls").update(update).eq("id", row.id);
  return update;
}
