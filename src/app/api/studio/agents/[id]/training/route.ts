import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { loadStudioView, studioAccess } from "@/lib/studio/load";
import { listTraining, readNewTraining, saveTraining } from "@/lib/studio/training";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

async function access(id: string) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return { session, supabase, businessId };
}

/** Everything the agent was taught: its own items and the business's shared ones, archived included. */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  try {
    return NextResponse.json({ items: await listTraining(allowed.supabase, allowed.businessId, id) });
  } catch (err) {
    return NextResponse.json({ error: `Couldn't read the training: ${(err as Error).message}` }, { status: 500 });
  }
}

/**
 * POST { items: [{kind, category, text, isCore, shared}], source }: saves the facts and rules the
 * owner reviewed. Refused whole when they'd take the agent past a cap. Returns the training and
 * the agent's view, whose draft now has changes to publish.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const { supabase, session, businessId } = allowed;

  const { items, source } = readNewTraining(await request.json().catch(() => null));
  const saved = await saveTraining(supabase, { businessId, employeeId: id, userId: session.userId, source, items }).catch(
    (err: Error) => ({ ok: false as const, error: `Couldn't save: ${err.message}`, status: 500 })
  );
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  const view = await loadStudioView(supabase, id);
  return NextResponse.json({ items: saved.items, view: "error" in view ? null : view });
}
