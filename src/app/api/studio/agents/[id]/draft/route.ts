import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { mergeAgentConfig, sanitizeAgentConfig } from "@/lib/studio/agent-config";
import { loadStudioView, studioAccess } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

async function access(id: string) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  if (!(await studioAccess(supabase, session, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return { session, supabase };
}

async function view(supabase: NonNullable<ReturnType<typeof createAdminClient>>, id: string) {
  const loaded = await loadStudioView(supabase, id);
  return "error" in loaded ? NextResponse.json({ error: loaded.error }, { status: 409 }) : NextResponse.json(loaded);
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  return view(allowed.supabase, id);
}

/**
 * Saves an edit to the draft. `revision` is the draft the editor started from: if someone
 * saved since, nothing is written and the editor is asked to reload, rather than one person's
 * edit silently replacing another's.
 */
export async function PATCH(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const { supabase, session } = allowed;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof body.revision !== "number") {
    return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  }

  const { data: row } = await supabase.from("agent_configs").select("draft, draft_revision").eq("ai_employee_id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (row.draft_revision !== body.revision) {
    return NextResponse.json({ error: "Someone else saved this agent since you opened it. Reload to see their changes." }, { status: 409 });
  }

  const draft = mergeAgentConfig(sanitizeAgentConfig(row.draft), body.changes);
  const { data: saved, error } = await supabase
    .from("agent_configs")
    .update({ draft, draft_revision: row.draft_revision + 1, updated_by: session.userId })
    .eq("ai_employee_id", id)
    .eq("draft_revision", row.draft_revision)
    .select("ai_employee_id");
  if (error) return NextResponse.json({ error: "Could not save." }, { status: 500 });
  if (!saved?.length) {
    return NextResponse.json({ error: "Someone else saved this agent since you opened it. Reload to see their changes." }, { status: 409 });
  }
  // The agent's name in the Studio is the name it goes by everywhere else on the platform.
  await supabase.from("ai_employees").update({ name: draft.identity.name }).eq("id", id).neq("name", draft.identity.name);
  return view(supabase, id);
}
