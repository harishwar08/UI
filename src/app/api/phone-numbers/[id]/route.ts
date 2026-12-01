import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { numbersOwner } from "@/lib/numbers/access";
import { listNumbers, readNumber, removeNumber, updateNumber } from "@/lib/numbers/numbers";

type RouteContext = { params: Promise<{ id: string }> };

/** GET: one number as it stands, which the page asks for while its test call rings. */
export async function GET(_request: Request, { params }: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;
  const number = (await listNumbers(owner.supabase, owner.businessId)).find((n) => n.id === id);
  return number ? NextResponse.json({ number }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

/** PATCH { agentId?, incomingOn?, stopRenting?, channels?, provider?, sipAddress?, sipUsername?, sipPassword?, transport? } */
export async function PATCH(request: Request, { params }: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const row = await readNumber(owner.supabase, owner.businessId, (await params).id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send what to change." }, { status: 400 });
  const saved = await updateNumber(owner.supabase, row, body as Record<string, unknown>);
  return saved.ok ? NextResponse.json({ number: saved.number }) : NextResponse.json({ error: saved.error }, { status: saved.status });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const row = await readNumber(owner.supabase, owner.businessId, (await params).id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const removed = await removeNumber(owner.supabase, row);
  return removed.ok ? NextResponse.json({ removed: true }) : NextResponse.json({ error: removed.error }, { status: removed.status });
}
