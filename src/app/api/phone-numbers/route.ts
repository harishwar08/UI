import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { numbersOwner } from "@/lib/numbers/access";
import { connectNumber, listNumbers } from "@/lib/numbers/numbers";

/** GET: the business's own phone numbers, without their passwords. */
export async function GET() {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ numbers: await listNumbers(owner.supabase, owner.businessId) });
}

/** POST { number, channels, provider, sipAddress, sipUsername, sipPassword, transport }: connects a number. */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the number's details." }, { status: 400 });
  const saved = await connectNumber(owner.supabase, owner, body as Record<string, unknown>);
  return saved.ok ? NextResponse.json({ number: saved.number }) : NextResponse.json({ error: saved.error }, { status: saved.status });
}
