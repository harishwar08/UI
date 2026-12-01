import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { numbersOwner } from "@/lib/numbers/access";
import { buyNumber } from "@/lib/numbers/buy";

/** POST { number }: buys the number for the business, its first month taken from credits. */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Pick a number from the list." }, { status: 400 });
  const bought = await buyNumber(owner.supabase, owner, body as Record<string, unknown>);
  return bought.ok ? NextResponse.json({ number: bought.number }) : NextResponse.json({ error: bought.error }, { status: bought.status });
}
