import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { sanitizeChecks } from "@/lib/studio/check-list";
import { checkModels, runCheck } from "@/lib/studio/checks";
import { studioAccess } from "@/lib/studio/load";
import { markTesting } from "@/lib/studio/pause";
import { loadPracticeAgent } from "@/lib/studio/practice";
import { takeStudioUse, refusalFor } from "@/lib/studio/usage";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

// A check is about thirteen Gemini calls in a row.
export const maxDuration = 60;

/**
 * POST { config, check }: runs one saved check against the editor's current draft (unsaved edits
 * included) and saves its result. The page runs several by calling this once per check.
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
  const { data: row, error: readError } = await supabase.from("agent_configs").select("checks").eq("ai_employee_id", id).maybeSingle();
  if (readError) return NextResponse.json({ error: "Checks need a database update that isn't applied yet." }, { status: 503 });
  const check = sanitizeChecks(row?.checks).find((c) => c.id === body?.check);
  if (!check) return NextResponse.json({ error: "That check isn't saved." }, { status: 404 });

  const loaded = await loadPracticeAgent(supabase, id, body?.config);
  if ("error" in loaded) return NextResponse.json({ error: loaded.error, errors: loaded.errors }, { status: loaded.errors ? 400 : 409 });

  const use = await takeStudioUse(supabase, businessId, "checks");
  if (use !== "ok") {
    const refusal = refusalFor("checks", use);
    return NextResponse.json({ error: refusal.error }, { status: refusal.status });
  }
  const models = checkModels(loaded.agent.temperature);
  if (!models) return NextResponse.json({ error: "Checks aren't available right now." }, { status: 503 });

  let run;
  try {
    run = await runCheck(check, loaded.agent, models);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }

  // Saved into the list as it is now, in case it was edited while this ran.
  const { data: latest } = await supabase.from("agent_configs").select("checks").eq("ai_employee_id", id).maybeSingle();
  const checks = sanitizeChecks(latest?.checks).map((c) => (c.id === check.id && c.scenario === check.scenario && c.expected === check.expected ? { ...c, lastRun: run } : c));
  await supabase.from("agent_configs").update({ checks }).eq("ai_employee_id", id);
  await markTesting(supabase, id);
  return NextResponse.json({ run });
}
