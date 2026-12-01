import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { isEmailConfigured } from "@/lib/delivery/channels";
import { studioAccess } from "@/lib/studio/load";
import { loadOutcomes } from "@/lib/studio/outcomes";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveCaptureFields } from "@/lib/voice/save-capture-fields";

type RouteContext = { params: Promise<{ id: string }> };

async function access(id: string) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return { supabase, businessId };
}

/** GET: what the agent finds out on calls, and where the business's call results go. */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const outcomes = await loadOutcomes(allowed.supabase, id, allowed.businessId);
  if (!outcomes) return NextResponse.json({ error: "Couldn't load this agent's outcomes. Try again." }, { status: 503 });
  return NextResponse.json({ ...outcomes, emailConfigured: isEmailConfigured() });
}

/**
 * PUT { fields, previous }: saves what the agent finds out, over the fields the tab opened with.
 * It isn't part of the draft: the next call uses it, without a publish.
 */
export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const saved = await saveCaptureFields(allowed.supabase, id, await request.json().catch(() => null));
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  return NextResponse.json({ fields: saved.fields, applied: saved.applied, unchanged: saved.unchanged });
}
