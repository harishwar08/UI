import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { loadStudioView, studioAccess } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST { paused: boolean }: pauses the agent, so it places no calls, or resumes it. Its draft and
 * published version are untouched; a resumed agent is live again if it has a voice agent to call with.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  if (!(await studioAccess(supabase, session, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (typeof body?.paused !== "boolean") return NextResponse.json({ error: "Say whether to pause." }, { status: 400 });

  // An agent with a voice agent of its own (published here, or live from before the Studio) goes back to live.
  const { data: row } = await supabase.from("agent_configs").select("published_revision, provider_agent_id").eq("ai_employee_id", id).maybeSingle();
  const status = body.paused ? "paused" : row && (row.published_revision > 0 || row.provider_agent_id) ? "live" : "draft";
  const { error } = await supabase.from("ai_employees").update({ status }).eq("id", id);
  if (error) return NextResponse.json({ error: "Could not change the agent's status." }, { status: 500 });

  const loaded = await loadStudioView(supabase, id);
  return "error" in loaded ? NextResponse.json({ error: loaded.error }, { status: 409 }) : NextResponse.json(loaded);
}
