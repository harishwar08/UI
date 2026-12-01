import { NextResponse } from "next/server";

import { billingOwner } from "@/lib/billing/owner";
import { confirmPayment } from "@/lib/billing/payments";

const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 200) : "");

/**
 * POST { orderId, paymentId, signature }: Checkout's success, checked with Razorpay, then the
 * credits are added (once, even if the webhook got there first). Answers what was added.
 */
export async function POST(request: Request) {
  const owner = await billingOwner();
  if ("error" in owner) return owner.error;

  const body = await request.json().catch(() => null);
  const proof = { orderId: text(body?.orderId), paymentId: text(body?.paymentId), signature: text(body?.signature) };
  if (!proof.orderId || !proof.paymentId || !proof.signature) return NextResponse.json({ error: "The payment details are missing." }, { status: 400 });

  const settled = await confirmPayment(owner.supabase, owner.businessId, proof);
  if (!settled.ok) return NextResponse.json({ error: settled.error }, { status: settled.status });
  const { payment } = settled;
  return NextResponse.json({ id: payment.id, receipt: payment.receipt_number, credits: (payment.amount_paise + payment.bonus_paise) / 100 });
}
