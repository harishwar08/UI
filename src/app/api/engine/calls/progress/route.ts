import { NextResponse } from "next/server";

import { engineAuthorized } from "@/lib/engine/auth";
import { saveEngineLeadProgress } from "@/lib/engine/fallback";
import { saveEngineTestProgress } from "@/lib/engine/test-call";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A call still running on our engine: the worker says it's ringing as it takes the call, then live
 * once answered. A Studio test call's also carry the transcript after each turn, for the Studio to
 * show as it happens. A lead call's are kept for the rescue (engine/fallback.ts): if the worker dies
 * before reporting, an answered call isn't placed again.
 */
export async function POST(request: Request) {
  if (!engineAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const callId = typeof body?.call_id === "string" ? body.call_id : "";
  const status = body?.status === "live" ? "live" : body?.status === "ringing" ? "ringing" : null;
  if (!callId || !status) return NextResponse.json({ error: "That isn't a call's progress." }, { status: 400 });

  const transcript = (Array.isArray(body?.transcript) ? body.transcript : []).flatMap((turn) => {
    const t = turn as Record<string, unknown> | null;
    const text = typeof t?.text === "string" ? t.text.trim() : "";
    if (!text || (t?.role !== "agent" && t?.role !== "user")) return [];
    return [{ role: t.role === "agent" ? ("agent" as const) : ("caller" as const), text: text.slice(0, 1000) }];
  });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "The database isn't configured." }, { status: 503 });

  const answeredAt = typeof body?.answered_at === "string" ? body.answered_at : null;
  if (await saveEngineTestProgress(supabase, callId, { status, answered_at: answeredAt, transcript })) {
    return NextResponse.json({ received: true });
  }
  if (await saveEngineLeadProgress(supabase, callId, status)) return NextResponse.json({ received: true });
  return NextResponse.json({ error: "No call has that id." }, { status: 404 });
}
