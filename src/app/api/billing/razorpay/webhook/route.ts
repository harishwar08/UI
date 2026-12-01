import { NextResponse } from "next/server";

import { settleWebhookPayment } from "@/lib/billing/payments";
import { webhookSignatureValid, type RazorpayPayment } from "@/lib/billing/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

const SETTLING_EVENTS = new Set(["payment.captured", "order.paid"]);

/**
 * Razorpay's events. A captured payment is credited here even when the owner closed the page
 * before Checkout could tell us. Razorpay retries anything but a 2xx, so a failed save answers 500.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!webhookSignatureValid(raw, request.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const event = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: RazorpayPayment } } };
  const payment = event.payload?.payment?.entity;
  if (!event.event || !SETTLING_EVENTS.has(event.event) || !payment) return NextResponse.json({ received: true });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const settled = await settleWebhookPayment(supabase, payment);
  if (settled && !settled.ok && settled.status >= 500) return NextResponse.json({ error: settled.error }, { status: 500 });
  return NextResponse.json({ received: true, settled: Boolean(settled?.ok) });
}
