import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { loadStudioView, studioAccess } from "@/lib/studio/load";
import { acceptSuggestion, dismissSuggestion } from "@/lib/studio/suggestions";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string; suggestionId: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST { action: "accept", kind, text } adds the suggestion, as the owner edited it, to the
 * agent's training and returns the training and the agent's view, whose draft now has changes to
 * publish. POST { action: "dismiss" } sets it aside.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { id, suggestionId } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId || !UUID.test(suggestionId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const owner = { businessId, employeeId: id, userId: session.userId };
  if (body?.action === "dismiss") {
    const dismissed = await dismissSuggestion(supabase, owner, suggestionId);
    return dismissed.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: dismissed.error }, { status: dismissed.status });
  }
  if (body?.action !== "accept") return NextResponse.json({ error: "Say whether to accept or dismiss it." }, { status: 400 });

  const saved = await acceptSuggestion(supabase, owner, suggestionId, { kind: body.kind, text: body.text });
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  const view = await loadStudioView(supabase, id);
  return NextResponse.json({ items: saved.items, view: "error" in view ? null : view });
}
