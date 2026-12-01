import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { loadQualityCriteria, qualityTrend, saveQualityCriteria } from "@/lib/studio/quality";
import { createAdminClient } from "@/lib/supabase/admin";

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

/**
 * GET: what a good call does for this agent, and how its calls measured up this week and last.
 * Both are null before the phase 41 migration; the trend alone is null when it can't be read.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const criteria = await loadQualityCriteria(allowed.supabase, id).catch((err: Error) => err);
  if (criteria instanceof Error) {
    console.warn("[Studio quality]", criteria.message);
    return NextResponse.json({ error: "Couldn't load what a good call does. Try again." }, { status: 503 });
  }
  const trend =
    criteria === null
      ? null
      : await qualityTrend(allowed.supabase, allowed.businessId, id).catch((err: Error) => {
          console.warn("[Studio quality] Trend not read:", err.message);
          return null;
        });
  return NextResponse.json({ criteria, trend });
}

/** PUT { quality, previous }: saves what a good call does. Calls are marked against it from the next one, without a publish. */
export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const body = await request.json().catch(() => null);
  const saved = await saveQualityCriteria(allowed.supabase, id, { quality: body?.quality, previous: body?.previous });
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  return NextResponse.json({ criteria: saved.quality, unchanged: saved.unchanged });
}
