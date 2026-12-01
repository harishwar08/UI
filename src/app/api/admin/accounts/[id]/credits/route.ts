import { NextResponse } from "next/server";

import { addCredits, grantFreeCredits, type CreditMethod } from "@/lib/admin/account";
import { getAdminSession } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Admin only. { free: true, rupees, note }: free credits, no receipt. Otherwise
 * { rupees, method, ref }: a payment the client made directly, with a receipt.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { rupees?: unknown; method?: unknown; ref?: unknown; free?: unknown; note?: unknown } | null;
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const { data: business } = await supabase.from("businesses").select("id").eq("id", id).maybeSingle();
  if (!business) return NextResponse.json({ error: "That account wasn't found." }, { status: 404 });

  if (body?.free === true) {
    const free = await grantFreeCredits(supabase, {
      businessId: id,
      rupees: Number(body.rupees),
      note: typeof body.note === "string" ? body.note : null,
      adminEmail: session.email ?? "admin",
    });
    return free.ok ? NextResponse.json(free) : NextResponse.json({ error: free.error }, { status: 400 });
  }

  const result = await addCredits(supabase, {
    businessId: id,
    rupees: Number(body?.rupees),
    method: String(body?.method ?? "") as CreditMethod,
    ref: typeof body?.ref === "string" ? body.ref : null,
    userId: session.userId,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  console.info(`[Admin] ${session.email} credited ₹${Number(body?.rupees)} to ${id} (receipt ${result.receipt})`);
  return NextResponse.json(result);
}
