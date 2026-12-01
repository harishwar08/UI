import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { studioAccess } from "@/lib/studio/load";
import { maskedPhone, readTestPhone } from "@/lib/studio/test-phone";
import {
  addTestPhone,
  listTransferNumbers,
  removeTransferNumber,
  sendTransferCode,
  transfersLive,
  verifyTransferCode,
} from "@/lib/studio/transfer-numbers";
import type { CodeResult } from "@/lib/studio/test-phone";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };
type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

/**
 * The transfer numbers of the agent's business: GET lists them; POST { phone } rings one with a
 * code, or POST { useTestPhone: true, phone } adds the caller's own checked test phone; PUT { phone,
 * code } checks the code; DELETE { phone } removes one. The business is always the agent's own.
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

/**
 * The list after a change, with the checked numbers the editor compiles with. When they can't be
 * read, verifiedNumbers is null, so the editor never takes a failed read for "none checked".
 */
async function numbers(supabase: Admin, businessId: string, extra: Record<string, unknown> = {}) {
  const list = await listTransferNumbers(supabase, businessId);
  return NextResponse.json({
    ...extra,
    numbers: list ?? [],
    ready: list !== null,
    verifiedNumbers: list ? list.filter((n) => n.verified).map((n) => n.phone) : null,
  });
}

function refused(result: Exclude<CodeResult, { ok: true }>) {
  return NextResponse.json({ error: result.error }, { status: result.status });
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const test = await readTestPhone(allowed.supabase, allowed.session.userId);
  return numbers(allowed.supabase, allowed.businessId, {
    live: transfersLive(),
    // The caller's own number, so a rule can use it once it's added.
    testPhone: test?.verified ? { phone: test.phone, masked: maskedPhone(test.phone) } : null,
  });
}

export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const { supabase, session, businessId } = allowed;
  const body = await request.json().catch(() => null);

  if (body?.useTestPhone === true) {
    const added = await addTestPhone(supabase, { userId: session.userId, businessId }, typeof body.phone === "string" ? body.phone : null);
    return added.ok ? numbers(supabase, businessId) : refused(added);
  }

  const sent = await sendTransferCode(supabase, { userId: session.userId, businessId }, typeof body?.phone === "string" ? body.phone : "");
  return sent.ok ? numbers(supabase, businessId, { sent: true }) : refused(sent);
}

export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const body = await request.json().catch(() => null);
  const checked = await verifyTransferCode(
    allowed.supabase,
    allowed.businessId,
    typeof body?.phone === "string" ? body.phone : "",
    typeof body?.code === "string" ? body.code : ""
  );
  return checked.ok ? numbers(allowed.supabase, allowed.businessId, { verified: true }) : refused(checked);
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const allowed = await access(id);
  if (allowed instanceof NextResponse) return allowed;
  const body = await request.json().catch(() => null);
  const removed = await removeTransferNumber(allowed.supabase, allowed.businessId, typeof body?.phone === "string" ? body.phone : "");
  return removed.ok ? numbers(allowed.supabase, allowed.businessId) : refused(removed);
}
