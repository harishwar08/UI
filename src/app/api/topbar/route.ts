import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { searchWorkspace, setupSteps, topBarNotices, topBarStatus } from "@/lib/data/topbar";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The dashboard top bar's data, one part at a time, for the business the dashboard shows:
 *   ?part=status          live calls, today's calls and the credit balance (polled)
 *   ?part=notices         what the bell lists
 *   ?part=setup           the setup guide's steps
 *   ?part=search&q=...    agents, campaigns and leads matching the query
 */
export async function GET(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const business = (await getOwnerWorkspace(session.userId)).primaryBusiness;
  if (!business) return NextResponse.json({ error: "No business yet" }, { status: 404 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Database client unavailable" }, { status: 500 });

  const params = new URL(request.url).searchParams;
  switch (params.get("part")) {
    case "status":
      return NextResponse.json(await topBarStatus(supabase, business.id));
    case "notices":
      return NextResponse.json({ notices: await topBarNotices(supabase, business.id) });
    case "setup":
      return NextResponse.json({ steps: await setupSteps(supabase, business.id) });
    case "search":
      return NextResponse.json(await searchWorkspace(supabase, business.id, params.get("q") ?? ""));
    default:
      return NextResponse.json({ error: "Unknown part" }, { status: 400 });
  }
}
