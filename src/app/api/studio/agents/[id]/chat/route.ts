import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { markTesting } from "@/lib/studio/pause";
import { agentTurn, loadPracticeAgent, practiceModel, readSampleLead, readTranscript } from "@/lib/studio/practice";
import { takeStudioUse, refusalFor } from "@/lib/studio/usage";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST { config, transcript, lead? }: the agent's next line in a practice chat, from the editor's
 * current draft (unsaved edits included) with the business's knowledge, and the documents it used.
 * The owner plays the caller. Nothing is saved, and nothing reaches calls.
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
  const transcript = readTranscript(body?.transcript);
  if (transcript.at(-1)?.role !== "caller") return NextResponse.json({ error: "Say something to the agent first." }, { status: 400 });

  const loaded = await loadPracticeAgent(supabase, id, body?.config, readSampleLead(body?.lead));
  if ("error" in loaded) return NextResponse.json({ error: loaded.error, errors: loaded.errors }, { status: loaded.errors ? 400 : 409 });

  const use = await takeStudioUse(supabase, businessId, "chat");
  if (use !== "ok") {
    const refusal = refusalFor("chat", use);
    return NextResponse.json({ error: refusal.error }, { status: refusal.status });
  }

  const model = practiceModel(loaded.agent.temperature);
  if (!model) return NextResponse.json({ error: "The chat isn't available right now." }, { status: 503 });
  const turn = await agentTurn(model, loaded.agent, transcript);
  if (!turn) return NextResponse.json({ error: "The agent didn't answer. Try again." }, { status: 502 });
  await markTesting(supabase, id);
  return NextResponse.json(turn);
}
