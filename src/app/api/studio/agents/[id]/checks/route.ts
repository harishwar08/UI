import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { mergeCheckEdits, sanitizeChecks } from "@/lib/studio/check-list";
import { studioAccess } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

/** GET: the agent's checks with their last results. */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  if (!(await studioAccess(supabase, session, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data, error } = await supabase.from("agent_configs").select("checks").eq("ai_employee_id", id).maybeSingle();
  // Before phase 37 there is no checks column: the list is just empty.
  if (error) return NextResponse.json({ checks: [] });
  return NextResponse.json({ checks: sanitizeChecks(data?.checks) });
}

/**
 * PUT { checks }: saves the list as the owner edited it. A check keeps its last result only while
 * its words are unchanged. Checks sit beside the draft, so saving them isn't an edit to publish.
 */
export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  if (!(await studioAccess(supabase, session, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const { data: row, error: readError } = await supabase.from("agent_configs").select("checks").eq("ai_employee_id", id).maybeSingle();
  if (readError) return NextResponse.json({ error: "Checks need a database update that isn't applied yet." }, { status: 503 });
  const checks = mergeCheckEdits(sanitizeChecks(row?.checks), sanitizeChecks(body?.checks));
  const { error } = await supabase.from("agent_configs").update({ checks }).eq("ai_employee_id", id);
  if (error) return NextResponse.json({ error: "Couldn't save the checks." }, { status: 500 });
  return NextResponse.json({ checks });
}
