import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { adoptAgent } from "@/lib/studio/adopt";
import { adoptableAgent, studioAccess } from "@/lib/studio/load";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST: brings an agent made before the Studio into it, as a draft that says what the live agent
 * says today. Its calls don't change until its owner publishes. Safe to send twice.
 */
export async function POST(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  if (!(await adoptableAgent(supabase, session, id))) {
    // Already in the Studio (a second click, or another tab) is fine; anything else isn't theirs.
    return (await studioAccess(supabase, session, id))
      ? NextResponse.json({ ok: true, imported: false })
      : NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const result = await adoptAgent(supabase, id, session.userId);
  return result.ok ? NextResponse.json(result) : NextResponse.json({ error: result.error }, { status: 409 });
}
