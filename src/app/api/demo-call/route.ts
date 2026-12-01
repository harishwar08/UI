import { randomUUID } from "crypto";
import { NextResponse } from "next/server";

import { DEMO_AGENTS, findDemoAgent } from "@/landing/demo-call/agents";
import { demoCallsConfigured, demoRoomName, normalizeIndianMobile, placeDemoCall, placeEngineDemoCall, refreshDemoCall } from "@/landing/demo-call/dispatch";
import { clientIpFrom, hashIp } from "@/lib/leads/rate-limit";
import { TURNSTILE_REFUSED, verifyTurnstile } from "@/lib/turnstile";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A visitor asks for a one-minute demo call from one of the agents on the landing page. Anyone
 * can type any number here, so every number gets one answered demo a day, a few tries if nobody
 * picks up, and each visitor and the whole site have caps too.
 */

const ANSWERED_PER_NUMBER_PER_DAY = 1;
const TRIES_PER_NUMBER_PER_DAY = 3;
const PER_VISITOR_PER_HOUR = 5;
const PER_DAY = Number(process.env.DEMO_CALLS_PER_DAY) || 100;
/** Long enough for a call to ring out, so a second click doesn't place a second call. */
const IN_FLIGHT_MINUTES = 3;

const DAY_MS = 24 * 60 * 60_000;

function refuse(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { agent?: unknown; phone?: unknown; consent?: unknown; turnstileToken?: unknown } | null;
  const agent = findDemoAgent(body?.agent);
  if (!agent) return refuse(400, `Pick one of the agents: ${DEMO_AGENTS.map((a) => a.title).join(", ")}.`);
  const phone = normalizeIndianMobile(body?.phone);
  if (!phone) return refuse(400, "Enter a 10-digit Indian mobile number.");
  if (body?.consent !== true) return refuse(400, "Please agree to receive the demo call first.");
  if (!(await verifyTurnstile(body?.turnstileToken, clientIpFrom(request)))) return refuse(403, TURNSTILE_REFUSED);

  const supabase = createAdminClient();
  if (!supabase || !demoCallsConfigured()) return refuse(503, "Demo calls aren't available right now. Please try again later.");

  const now = Date.now();
  const since = (ms: number) => new Date(now - ms).toISOString();
  const ipHash = hashIp(clientIpFrom(request));

  const { data: rows, error: readError } = await supabase
    .from("demo_calls")
    .select("id, room, status, answered_at, created_at, phone, agent")
    .eq("phone", phone)
    .gte("created_at", since(DAY_MS));
  if (readError) {
    // Most likely the phase 24 migration hasn't been applied yet.
    console.error("[demo-call] can't read demo_calls:", readError.message);
    return refuse(503, "Demo calls aren't available right now. Please try again later.");
  }
  // Calls only move on while their page asks, so one whose page was closed may still say it's ringing.
  const recent = await Promise.all(
    rows.map(async (c) =>
      ["queued", "dialling", "on_call"].includes(c.status) ? { ...c, ...((await refreshDemoCall(supabase, c).catch(() => null)) ?? {}) } : c
    )
  );

  const inFlight = recent.some(
    (c) =>
      (["dialling", "on_call"].includes(c.status) && Date.parse(c.created_at) > now - IN_FLIGHT_MINUTES * 60_000) ||
      (c.status === "queued" && Date.parse(c.created_at) > now - 25_000),
  );
  if (inFlight) return refuse(409, "We're already calling this number. Please pick up!");
  if (recent.filter((c) => c.status === "on_call" || c.status === "ended").length >= ANSWERED_PER_NUMBER_PER_DAY) {
    return refuse(429, "This number has already had its free one-minute demo today. To talk longer, please recharge.");
  }
  const dialAttempts = recent.filter((c) => ["dialling", "on_call", "ended", "no_answer", "busy"].includes(c.status));
  if (dialAttempts.length >= TRIES_PER_NUMBER_PER_DAY) return refuse(429, "We couldn't reach this number today. Please try again tomorrow.");

  if (ipHash) {
    const { count } = await supabase
      .from("demo_calls")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", since(60 * 60_000));
    if ((count ?? 0) >= PER_VISITOR_PER_HOUR) return refuse(429, "Too many demo calls from here. Please try again in an hour.");
  }
  const { count: today } = await supabase
    .from("demo_calls")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since(DAY_MS));
  if ((today ?? 0) >= PER_DAY) return refuse(503, "We've reached today's limit for demo calls. Please try again tomorrow.");

  const id = randomUUID();
  const { error: insertError } = await supabase
    .from("demo_calls")
    .insert({ id, phone, agent: agent.id, ip_hash: ipHash, room: demoRoomName(id) });
  if (insertError) {
    console.error("[demo-call] can't save the request:", insertError.message);
    return refuse(503, "Demo calls aren't available right now. Please try again later.");
  }

  // Our engine rings it when a worker has room; it moves the row on from "queued" itself.
  if (await placeEngineDemoCall(supabase, { id, phone, agent })) return NextResponse.json({ id });

  try {
    const callId = await placeDemoCall(supabase, { phone, agent });
    // room keeps the Cartesia call's id from here on, so the call can be followed.
    await supabase.from("demo_calls").update({ room: callId, status: "dialling" }).eq("id", id);
  } catch (err) {
    const message = (err as Error).message;
    console.error("[demo-call] dispatch failed:", message);
    await supabase.from("demo_calls").update({ status: "failed", error: `dispatch: ${message}`.slice(0, 500) }).eq("id", id);
    return refuse(502, "We couldn't start the call. Please try again in a minute.");
  }

  return NextResponse.json({ id });
}
