import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { addPronunciation, listPronunciations, removePronunciation, updatePronunciation, type PronunciationResult } from "@/lib/studio/pronunciations";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };
type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

/**
 * How the agent's business says words, shared by all its agents: GET lists them; POST { word,
 * sayAs } adds one; PUT { id, word, sayAs } changes one; DELETE { id } removes one. The business
 * is always the agent's own.
 */
async function access(id: string) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const businessId = await studioAccess(supabase, session, id);
  if (!businessId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return { session, supabase, businessId };
}

/** The list after a change. When it can't be read, ready is false, so the editor never takes a failed read for "none". */
async function words(supabase: Admin, businessId: string) {
  const list = await listPronunciations(supabase, businessId);
  return NextResponse.json({ pronunciations: list ?? [], ready: list !== null });
}

function refused(result: Exclude<PronunciationResult, { ok: true }>) {
  return NextResponse.json({ error: result.error }, { status: result.status });
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  return words(allowed.supabase, allowed.businessId);
}

export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const body = await request.json().catch(() => null);
  const added = await addPronunciation(allowed.supabase, { userId: allowed.session.userId, businessId: allowed.businessId }, { word: body?.word, sayAs: body?.sayAs });
  return added.ok ? words(allowed.supabase, allowed.businessId) : refused(added);
}

export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const body = await request.json().catch(() => null);
  const changed = await updatePronunciation(allowed.supabase, allowed.businessId, body?.id, { word: body?.word, sayAs: body?.sayAs });
  return changed.ok ? words(allowed.supabase, allowed.businessId) : refused(changed);
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const body = await request.json().catch(() => null);
  const removed = await removePronunciation(allowed.supabase, allowed.businessId, body?.id);
  return removed.ok ? words(allowed.supabase, allowed.businessId) : refused(removed);
}
