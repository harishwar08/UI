import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { readTestCall } from "@/lib/studio/test-call";
import { createAdminClient } from "@/lib/supabase/admin";
import { lineAsTurn, transcriptLanguage } from "@/lib/voice/transcript-views";
import { turnVersions } from "@/lib/voice/translate-transcript";

type RouteContext = { params: Promise<{ id: string }> };

// Lines per request: the Studio asks for the few that came in since its last look.
const MAX_LINES = 20;

/**
 * POST { call, lines }: those lines (by index) of a test call's transcript in the call's language
 * and script, in English letters and in English, so the owner can read the call in any of them as
 * it goes. The lines are read from the call itself, never taken from the browser, and each comes
 * back with its text so a line that changed since is not mistaken for the new one.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const callId = typeof body?.call === "string" ? body.call : "";
  const asked: unknown[] = Array.isArray(body?.lines) ? body.lines : [];

  let call;
  try {
    call = await readTestCall(supabase, businessId, id, callId, { settle: false });
  } catch (err) {
    console.error(`[Studio] couldn't read test call ${callId}: ${(err as Error).message}`);
    return NextResponse.json({ error: "Couldn't read the call just now." }, { status: 502 });
  }
  if (!call) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const lines = call.transcript;
  const picked = [...new Set(asked)]
    .filter((i): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < lines.length)
    .slice(0, MAX_LINES);
  const language = transcriptLanguage(lines.map(lineAsTurn));
  if (!language || !picked.length) return NextResponse.json({ lines: [] });

  const versions = await turnVersions(picked.map((i) => lineAsTurn(lines[i]!)), language);
  return NextResponse.json({ lines: picked.map((i, k) => ({ ...lines[i]!, ...versions[k] })) });
}
