import { NextResponse } from "next/server";

import { engineAuthorized } from "@/lib/engine/auth";
import { finishNumberTest, readNumberTestReport } from "@/lib/numbers/test";
import { createAdminClient } from "@/lib/supabase/admin";

/** A "Test my number" call's outcome, from the worker (voice-agent/agent.py, run_number_test). */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const report = readNumberTestReport(await request.json().catch(() => null));
  if (!report) return NextResponse.json({ error: "That isn't a number test report." }, { status: 400 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "The database isn't configured." }, { status: 503 });

  // Gone when a newer test replaced it or the number was removed: nothing to retry.
  const found = await finishNumberTest(supabase, report);
  return found ? NextResponse.json({ received: true }) : NextResponse.json({ error: "No number is waiting on that test." }, { status: 410 });
}
