import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { numbersOwner } from "@/lib/numbers/access";
import { finishBoughtNumber } from "@/lib/numbers/buy";
import { readNumber } from "@/lib/numbers/numbers";
import { startNumberTest } from "@/lib/numbers/test";

type RouteContext = { params: Promise<{ id: string }> };

/** POST: "Test my number": rings the owner's checked phone from the number. */
export async function POST(_request: Request, { params }: RouteContext) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });
  let row = await readNumber(owner.supabase, owner.businessId, (await params).id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // A bought number whose set-up on our engine failed tries it again first.
  if (row.source === "bought" && !row.livekit_trunk_id) {
    await finishBoughtNumber(owner.supabase, row);
    row = (await readNumber(owner.supabase, owner.businessId, row.id)) ?? row;
  }

  const started = await startNumberTest(owner.supabase, owner, row);
  return started.ok
    ? NextResponse.json({ number: started.number })
    : NextResponse.json({ error: started.error, needsPhone: started.needsPhone ?? false }, { status: started.status });
}
