import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { agentKnowledgeGaps, listSuggestions } from "@/lib/studio/suggestions";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * What the agent's real calls showed: its waiting suggestions, and the questions callers asked
 * that it couldn't answer. Each is null when it couldn't be read, so one never hides the other.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const unread = (what: string) => (err: Error) => {
    console.warn(`[Studio suggestions] Couldn't read ${what} for ${id}: ${err.message}`);
    return null;
  };
  const [suggestions, gaps] = await Promise.all([
    listSuggestions(supabase, businessId, id).catch(unread("the suggestions")),
    agentKnowledgeGaps(supabase, businessId, id).catch(unread("the unanswered questions")),
  ]);
  return NextResponse.json({ suggestions, gaps });
}
