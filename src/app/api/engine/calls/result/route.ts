import { after, NextResponse } from "next/server";

import { engineAuthorized } from "@/lib/engine/auth";
import { moveCallToCartesia } from "@/lib/engine/fallback";
import { engineCallResult, readEngineReport } from "@/lib/engine/result";
import { finishEngineTestCall } from "@/lib/engine/test-call";
import { releaseLine } from "@/lib/numbers/lines";
import { createAdminClient } from "@/lib/supabase/admin";
import { afterCallRecorded, recordCallResult } from "@/lib/voice/call-result";

/**
 * A finished call on our engine, reported by the worker. It goes through the same
 * recordCallResult as a Cartesia call, so analysis, billing, campaigns, callbacks, WhatsApp
 * follow-ups and delivery treat both alike, and an incoming call (saved as a lead's by
 * /api/engine/calls/incoming) goes the same way. A lead call the engine never got to dial goes out
 * on Cartesia instead (engine/fallback.ts); a Studio test call is kept for the Studio and charged.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const report = readEngineReport(await request.json().catch(() => null));
  if (!report) return NextResponse.json({ error: "That isn't a call report." }, { status: 400 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "The database isn't configured." }, { status: 503 });

  if (report.kind === "test" || report.kind === "talk") {
    // The row is saved before the call is placed, so a missing one isn't coming.
    const found = await finishEngineTestCall(supabase, report);
    return found ? NextResponse.json({ received: true }) : NextResponse.json({ error: "No test call has that id." }, { status: 410 });
  }

  // Saved by whoever placed the call, under the id the dispatch gave it. The worker retries a
  // 404, which covers a call that failed before that save landed.
  const { data: attempt, error } = await supabase
    .from("call_attempts")
    .select("id, lead_id, business_id, attempt_id, status")
    .eq("attempt_id", report.call_id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!attempt) return NextResponse.json({ error: "No call was placed under that id." }, { status: 404 });
  // A report sent twice (the worker retrying a timeout) is saved once.
  if (attempt.status !== "dispatched") return NextResponse.json({ received: true, duplicate: true });
  // The call is over, so the line it held on the business's own number is free for the next.
  await releaseLine(supabase, report.call_id);

  if (report.retry_on_cartesia && report.to) {
    const job = { employee_id: report.employee_id, phone_number: report.to, variables: report.variables };
    const why = report.error ?? "The engine couldn't place the call.";
    // Before answering: a report the worker sends again meanwhile must find the row moved, not move
    // it twice. The move is claimed on the row first, so the minute tick can't move it as well.
    let outcome;
    try {
      outcome = await moveCallToCartesia(supabase, attempt, job, why);
    } catch (err) {
      // The claim couldn't be read: the worker retries, rather than the lead risk two calls.
      console.error(`[Engine] ${report.call_id}: move to Cartesia not started:`, err);
      return NextResponse.json({ error: "Couldn't move the call just now." }, { status: 503 });
    }
    return NextResponse.json({ received: true, moved_to: outcome === "moved" ? "cartesia" : null, ...(outcome === "taken" ? { duplicate: true } : {}) });
  }

  const result = engineCallResult(report);
  const saved = await recordCallResult(supabase, attempt, result);
  if (saved) after(() => afterCallRecorded(supabase, attempt, result));
  return NextResponse.json({ received: true });
}
