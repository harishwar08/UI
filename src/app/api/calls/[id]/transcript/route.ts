import { NextResponse } from "next/server";

import { canAccessBusiness, getAccessScope } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasTranscriptVersions } from "@/lib/voice/transcript-views";
import { addTranscriptVersions } from "@/lib/voice/translate-transcript";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Makes a call's transcript readable in its language's script, in English letters and in
 * English when the owner opens it without those versions, saves them and sends it back.
 * After-call work makes them a few seconds after the call ends; this covers a call opened
 * sooner, one from before the versions existed, and one whose versions came out wrong.
 */
export async function POST(_request: Request, { params }: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const { data: attempt } = await supabase
    .from("call_attempts")
    .select("id, business_id, transcript")
    .eq("id", (await params).id)
    .maybeSingle();
  // Not found and not yours look the same, so other businesses' call ids cannot be probed.
  if (!attempt || !canAccessBusiness(await getAccessScope(supabase, session), attempt.business_id)) {
    return NextResponse.json({ error: "Call not found" }, { status: 404 });
  }

  const transcript = attempt.transcript;
  if (hasTranscriptVersions(transcript)) return NextResponse.json({ transcript });

  const versions = await addTranscriptVersions(transcript);
  if (versions?.some((turn) => turn.english)) {
    const { error } = await supabase.from("call_attempts").update({ transcript: versions }).eq("id", attempt.id);
    if (error) console.error("[Transcript versions] Not saved for attempt", attempt.id, error.message);
  }
  return NextResponse.json({ transcript: versions });
}
