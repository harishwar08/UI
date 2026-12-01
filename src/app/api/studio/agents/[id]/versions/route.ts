import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { loadStudioView, studioAccess } from "@/lib/studio/load";
import { listVersions, restoreDraft } from "@/lib/studio/versions";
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

/** The last ten published versions, newest first. */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  return NextResponse.json({ versions: await listVersions(allowed.supabase, id, allowed.session.userId) });
}

/**
 * POST { revision, versionId? }: copies a version into the draft, or with no versionId puts the
 * draft back to what callers hear (Undo). Nothing reaches calls until the owner publishes.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const { supabase, session } = allowed;

  const body = await request.json().catch(() => null);
  if (typeof body?.revision !== "number") return NextResponse.json({ error: "Reload the page and try again." }, { status: 400 });
  const versionId = typeof body.versionId === "string" ? body.versionId : null;

  const restored = await restoreDraft(supabase, id, { versionId, revision: body.revision, userId: session.userId });
  if (!restored.ok) return NextResponse.json({ error: restored.error }, { status: restored.status });
  const loaded = await loadStudioView(supabase, id);
  if ("error" in loaded) return NextResponse.json({ error: loaded.error }, { status: 409 });
  return NextResponse.json({ restored: restored.number, shared: restored.shared, view: loaded });
}
