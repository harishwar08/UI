import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { loadStudioView, studioAccess } from "@/lib/studio/load";
import { publishAgent } from "@/lib/studio/publish";
import { createAdminClient } from "@/lib/supabase/admin";
import { forOwner } from "@/lib/voice/owner-error";

type RouteContext = { params: Promise<{ id: string }> };

/** Publishes the saved draft: the next call uses it. */
export async function POST(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  if (!(await studioAccess(supabase, session, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const result = await publishAgent(supabase, id, { userId: session.userId });
  if (!result.ok) {
    return NextResponse.json({ error: forOwner(result.error), errors: result.errors ?? [], warnings: result.warnings ?? [] }, { status: 422 });
  }
  const loaded = await loadStudioView(supabase, id);
  return NextResponse.json({
    unchanged: result.unchanged,
    version: result.version,
    warnings: result.warnings,
    view: "error" in loaded ? null : loaded,
  });
}
