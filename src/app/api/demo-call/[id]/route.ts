import { NextResponse } from "next/server";

import { refreshDemoCall } from "@/landing/demo-call/dispatch";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

const UNDERWAY = new Set(["queued", "dialling", "on_call"]);

/**
 * Where a demo call has got to, for the page to show while the visitor waits: written by our
 * engine's worker, or read from Cartesia and saved as it changes (refreshDemoCall). The id is an
 * unguessable UUID and the answer leaves out the number.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Unknown call." }, { status: 404 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Unavailable." }, { status: 503 });

  const { data: call } = await supabase
    .from("demo_calls")
    .select("id, room, status, answered_at, seconds, created_at, phone, agent")
    .eq("id", id)
    .maybeSingle();
  if (!call) return NextResponse.json({ error: "Unknown call." }, { status: 404 });

  const now = UNDERWAY.has(call.status) ? await refreshDemoCall(supabase, call).catch(() => null) : null;
  return NextResponse.json(
    { status: now?.status ?? call.status, seconds: now?.seconds ?? call.seconds },
    { headers: { "Cache-Control": "no-store" } },
  );
}
