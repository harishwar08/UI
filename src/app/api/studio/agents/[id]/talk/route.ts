import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { readSampleLead } from "@/lib/studio/practice";
import { startTalk } from "@/lib/studio/talk";
import { createAdminClient } from "@/lib/supabase/admin";
import { forOwner } from "@/lib/voice/owner-error";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST { config, lead? }: readies the agent's test copy with the editor's draft (unsaved edits
 * included) and answers { url }, the WebSocket the browser talks to it on. The address carries a
 * token that lasts only long enough to connect. An agent on our own engine answers
 * { engine: { url, token } } instead: the LiveKit room the engine waits in.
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
  const started = await startTalk(supabase, { userId: session.userId, businessId }, id, body?.config, readSampleLead(body?.lead));
  if (!started.ok) return NextResponse.json({ error: forOwner(started.error), errors: started.errors }, { status: started.status });
  // The token must never be cached.
  const answer = "engine" in started ? { engine: started.engine } : { url: started.url };
  return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
}
