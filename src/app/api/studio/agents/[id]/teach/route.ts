import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { readTeachInput, teach } from "@/lib/studio/teach";
import { listTraining } from "@/lib/studio/training";
import { takeStudioUse, refusalFor } from "@/lib/studio/usage";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

// Reading a photo takes a few seconds; a retry after an unreadable answer doubles it.
export const maxDuration = 60;

/**
 * POST { text?, image? }: what the owner typed, said or photographed, as facts and rules for them
 * to check, each marked when it repeats or contradicts something the agent already knows.
 * `image` is a data URL the browser has already shrunk. Saves nothing. Counts against the daily
 * AI uses.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const input = readTeachInput(await request.json().catch(() => null));
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });

  const [{ data: business }, { data: employee }] = await Promise.all([
    supabase.from("businesses").select("name, industry").eq("id", businessId).maybeSingle(),
    supabase.from("ai_employees").select("name").eq("id", id).maybeSingle(),
  ]);
  if (!business || !employee) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const use = await takeStudioUse(supabase, businessId, "ai");
  if (use !== "ok") {
    const refusal = refusalFor("ai", use);
    return NextResponse.json({ error: refusal.error }, { status: refusal.status });
  }

  let existing;
  try {
    existing = (await listTraining(supabase, businessId, id)).filter((e) => !e.archived);
  } catch (err) {
    return NextResponse.json({ error: `Couldn't read what the agent knows: ${(err as Error).message}` }, { status: 500 });
  }
  const result = await teach({ teach: input, existing, business, agentName: employee.name });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
  return NextResponse.json({ proposals: result.value });
}
