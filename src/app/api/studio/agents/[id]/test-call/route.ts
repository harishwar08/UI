import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { readSampleLead } from "@/lib/studio/practice";
import { readTestCall, startTestCall } from "@/lib/studio/test-call";
import { createAdminClient } from "@/lib/supabase/admin";
import { forOwner } from "@/lib/voice/owner-error";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST { config, lead?, phone? }: rings `phone`, any Indian mobile with no code to check it (without
 * one, the owner's checked number), from the agent's test copy, with the editor's current draft
 * (unsaved edits included). Uses credits like any call and never becomes a lead.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const phone = typeof body?.phone === "string" ? body.phone : undefined;
  const started = await startTestCall(supabase, { userId: session.userId, businessId }, id, body?.config, readSampleLead(body?.lead), phone);
  if (!started.ok) {
    return NextResponse.json({ error: forOwner(started.error), needsPhone: started.needsPhone, needsCredits: started.needsCredits, errors: started.errors }, { status: started.status });
  }
  return NextResponse.json({ callId: started.callId });
}

/** GET ?call=<id>: how a test call of this agent is going, with its transcript so far. */
export async function GET(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const callId = new URL(request.url).searchParams.get("call") ?? "";
  try {
    const call = await readTestCall(supabase, businessId, id, callId);
    return call ? NextResponse.json(call) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (err) {
    console.error(`[Studio] couldn't read test call ${callId}: ${(err as Error).message}`);
    return NextResponse.json({ error: "Couldn't read the call just now." }, { status: 502 });
  }
}
