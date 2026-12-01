import { NextResponse } from "next/server";

import { getSessionContext } from "@/lib/auth/session";
import { numbersOwner } from "@/lib/numbers/access";
import { listForSale } from "@/lib/numbers/buy";

/** GET ?area=80&digits=1234&page=1: a page of the numbers the owner can buy, live from Vobiz. */
export async function GET(request: Request) {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owner = await numbersOwner(session);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const query = new URL(request.url).searchParams;
  const list = await listForSale(query.get("area") ?? "", query.get("digits") ?? "", Number(query.get("page")) || 1);
  return list.ok ? NextResponse.json(list) : NextResponse.json({ error: list.error }, { status: list.status });
}
