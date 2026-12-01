import { randomUUID } from "crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { after, NextResponse } from "next/server";

import { settleMissedPayments } from "@/lib/billing/payments";
import { runCampaignTick } from "@/lib/campaigns/engine";
import { cronAuthorized } from "@/lib/cron-auth";
import type { Database } from "@/lib/database.types";
import { rescueUntakenEngineCalls, sweepLostEngineReports } from "@/lib/engine/fallback";
import { watchEngine } from "@/lib/engine/watch";
import { releaseStuckCallbacks, runDueCallbacks } from "@/lib/leads/callbacks";
import { settleNumberRent } from "@/lib/numbers/buy";
import { settleTestCalls } from "@/lib/studio/test-call-charges";
import { createAdminClient } from "@/lib/supabase/admin";
import { chargeMissedCalls, reanalyseMissedCalls } from "@/lib/voice/call-result";

type AdminClient = SupabaseClient<Database>;

const LEASE = "scheduler-tick";
// Only for a tick that died holding the lease: a finished tick gives it back at once.
const LEASE_SECONDS = 5 * 60;

/**
 * pg_cron fires every minute whether or not the last tick finished, so a slow tick and the next
 * one could both dial. Each tick takes the lease first (phase 59) and skips its work while another
 * holds it. Before phase 59 is pushed, or when the lease can't be read, the tick runs as before:
 * a missed minute of calls is worse than the claims each step already makes.
 */
async function takeLease(supabase: AdminClient, holder: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("try_cron_lease", { p_name: LEASE, p_ttl_secs: LEASE_SECONDS, p_holder: holder });
  if (error) {
    console.warn(`[Tick] lease not taken (${error.message}); running without it`);
    return true;
  }
  return data === true;
}

async function giveLeaseBack(supabase: AdminClient, holder: string) {
  const { error } = await supabase.rpc("release_cron_lease", { p_name: LEASE, p_holder: holder });
  if (error && error.code !== "PGRST202" && error.code !== "42883") console.warn(`[Tick] lease not given back: ${error.message}`);
}

// Each tick dials real phones (campaign contacts and callbacks that are due), so only the scheduler may trigger it.
export async function GET(request: Request) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const holder = randomUUID();
  if (!(await takeLease(supabase, holder))) return NextResponse.json({ skipped: "another tick is still running" });

  try {
    // Callbacks a dead run left "calling" go back on the list (or are done, if their call went out).
    const callbacksReleased = await releaseStuckCallbacks(supabase);
    const results = await runCampaignTick(supabase);
    const callbacks = await runDueCallbacks(supabase);
    // Engine calls no worker took go out on Cartesia, a minute or two late rather than never.
    const movedToCartesia = await rescueUntakenEngineCalls(supabase);
    // Engine calls whose report never arrived are saved, so their lead and campaign move on.
    const lostReports = await sweepLostEngineReports(supabase);
    // Calls whose charge a restart dropped (it runs after the answer) are charged now.
    const callsCharged = await chargeMissedCalls(supabase);
    // An email to us when engine calls went to Cartesia or the engine went quiet; at most hourly.
    const engineAlert = await watchEngine(supabase);
    // Test calls whose owner closed the Studio before they ended are charged here at the latest.
    const testCallsSettled = await settleTestCalls(supabase);
    // Payments from the last quarter hour that nobody confirmed; the Usage page catches older ones.
    const paymentsSettled = await settleMissedPayments(supabase, { olderThanMs: 60_000, newerThanMs: 15 * 60_000, limit: 20 });
    // Monthly rent for numbers bought here; unpaid ones pause, given-back ones leave their account.
    const numberRent = await settleNumberRent(supabase);
    // Picked-up calls the model was too busy to analyse when they ended get their outcome now. After
    // the answer, as it waits on the model; outside the lease, as each call is saved only once.
    after(async () => {
      try {
        const { analysed, left } = await reanalyseMissedCalls(supabase);
        if (analysed || left) console.info(`[Reanalyse] ${analysed} call(s) analysed, ${left} still waiting`);
      } catch (err) {
        console.error("[Reanalyse] Failed:", err);
      }
    });
    return NextResponse.json({
      ran: results.length,
      results,
      callbacks,
      callbacksReleased,
      movedToCartesia,
      lostReports,
      callsCharged,
      engineAlert,
      testCallsSettled,
      paymentsSettled,
      numberRent,
    });
  } finally {
    await giveLeaseBack(supabase, holder);
  }
}
