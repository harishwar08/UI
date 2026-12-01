import { NextResponse } from "next/server";

import { buildEngineAgent } from "@/lib/engine/agent";
import { engineAuthorized } from "@/lib/engine/auth";
import { engineTestDraft } from "@/lib/engine/test-call";
import { publicBaseUrl } from "@/lib/public-url";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The agent our engine runs on a call (src/lib/engine/agent.ts), asked for by the worker with
 * { employee_id, source, call_id }. A Studio test call ("draft") runs the draft it was placed with.
 * Only the engine may ask: the agent carries the business's knowledge.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { employee_id?: unknown; source?: unknown; call_id?: unknown } | null;
  const employeeId = typeof body?.employee_id === "string" ? body.employee_id : "";
  const callId = typeof body?.call_id === "string" ? body.call_id : "";
  const source = body?.source === "draft" ? "draft" : "live";

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "The database isn't configured." }, { status: 503 });

  // Without one kept (a test placed before phase 48), the saved draft.
  const draft = source === "draft" && callId ? await engineTestDraft(supabase, callId, employeeId) : null;
  const agent = await buildEngineAgent(supabase, employeeId, {
    source,
    draft: draft ?? undefined,
    baseUrl: await publicBaseUrl(),
    test: source === "draft",
  });
  if ("error" in agent) return NextResponse.json({ error: agent.error }, { status: 404 });
  return NextResponse.json(agent);
}
