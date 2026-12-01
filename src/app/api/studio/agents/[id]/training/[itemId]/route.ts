import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { loadStudioView, studioAccess } from "@/lib/studio/load";
import { readTrainingPatch, updateTraining } from "@/lib/studio/training";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string; itemId: string }> };

/**
 * PATCH { kind?, category?, content?, isCore?, archived?, shared? }: edits one item the agent
 * uses, archives or restores it, or shares it with every agent of the business. Returns the
 * training and the agent's view, as saving does.
 */
export async function PATCH(request: Request, { params }: RouteContext) {
  const { id, itemId } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const patch = readTrainingPatch(await request.json().catch(() => null));
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  const updated = await updateTraining(supabase, { businessId, employeeId: id, userId: session.userId, itemId, patch }).catch(
    (err: Error) => ({ ok: false as const, error: `Couldn't save: ${err.message}`, status: 500 })
  );
  if (!updated.ok) return NextResponse.json({ error: updated.error }, { status: updated.status });
  const view = await loadStudioView(supabase, id);
  return NextResponse.json({ items: updated.items, view: "error" in view ? null : view });
}
