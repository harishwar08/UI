import { NextResponse } from "next/server";

import { billingOwner } from "@/lib/billing/owner";
import { readPaymentChoice, startPayment } from "@/lib/billing/payments";

/**
 * POST { plan: "starter" | "growth" | "business" } or { rupees: 49–5000 }: makes the Razorpay
 * order and answers the options Checkout opens with. Prices come from the server, never the browser.
 */
export async function POST(request: Request) {
  const owner = await billingOwner();
  if ("error" in owner) return owner.error;

  const read = readPaymentChoice(await request.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });

  const started = await startPayment(
    owner.supabase,
    { userId: owner.session.userId, businessId: owner.businessId, email: owner.session.email || null },
    read.choice
  );
  if (!started.ok) return NextResponse.json({ error: started.error }, { status: started.status });
  return NextResponse.json(started.checkout, { headers: { "Cache-Control": "no-store" } });
}
