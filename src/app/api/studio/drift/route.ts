import { NextResponse } from "next/server";

import { cronAuthorized } from "@/lib/cron-auth";
import { runDriftWatch } from "@/lib/studio/drift-watch";
import { sweepDictionaries } from "@/lib/studio/pronunciations";
import { createAdminClient } from "@/lib/supabase/admin";

// One provider read per published agent, eight at a time.
export const maxDuration = 60;

/**
 * The daily Studio run (pg_cron, phase 59): the drift watch records which live agents no longer match
 * what the platform published, then dictionaries of words no agent says any more are removed.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const started = Date.now();
  const report = await runDriftWatch(supabase);
  // Each removal can wait 15 seconds on the provider, so none starts in the last 20.
  const dictionaries = await sweepDictionaries(supabase, undefined, new Date(), started + (maxDuration - 20) * 1000);
  return NextResponse.json({ ...report, dictionaries }, { status: "error" in report ? 500 : 200 });
}
