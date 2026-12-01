/**
 * Razorpay's REST API, called directly (no SDK): orders, payments and the two signatures.
 * Keys come from RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (test keys start rzp_test_), and the
 * webhook's own secret from RAZORPAY_WEBHOOK_SECRET.
 */

import { createHmac, timingSafeEqual } from "crypto";

const RAZORPAY_API = "https://api.razorpay.com/v1";

export type RazorpayKeys = { keyId: string; keySecret: string };

export function razorpayKeys(): RazorpayKeys | null {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  // Test keys on the live site would hand out real credits for Razorpay's public test cards.
  if (process.env.VERCEL_ENV === "production" && keyId.startsWith("rzp_test_")) {
    console.error("[Billing] Razorpay test keys are set on production; payments stay off until live keys are added.");
    return null;
  }
  return { keyId, keySecret };
}

export type RazorpayOrder = { id: string; amount: number; currency: string; status: string };

/** The parts of a payment we check before crediting it. */
export type RazorpayPayment = {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  method?: string | null;
};

async function razorpay<T>(keys: RazorpayKeys, path: string, body?: unknown): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  try {
    const res = await fetch(`${RAZORPAY_API}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, status: res.status, error: data?.error?.description ?? `Razorpay answered ${res.status}` };
    return { ok: true, data: data as T };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : "Razorpay couldn't be reached" };
  }
}

export function createOrder(keys: RazorpayKeys, order: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
  return razorpay<RazorpayOrder>(keys, "/orders", {
    amount: order.amountPaise,
    currency: "INR",
    receipt: order.receipt.slice(0, 40),
    notes: order.notes,
  });
}

export function fetchPayment(keys: RazorpayKeys, paymentId: string) {
  return razorpay<RazorpayPayment>(keys, `/payments/${encodeURIComponent(paymentId)}`);
}

/** Every attempt to pay an order, failed ones included. */
export function fetchOrderPayments(keys: RazorpayKeys, orderId: string) {
  return razorpay<{ items: RazorpayPayment[] }>(keys, `/orders/${encodeURIComponent(orderId)}/payments`);
}

/** Only needed if the account doesn't capture payments automatically. */
export function capturePayment(keys: RazorpayKeys, payment: RazorpayPayment) {
  return razorpay<RazorpayPayment>(keys, `/payments/${encodeURIComponent(payment.id)}/capture`, {
    amount: payment.amount,
    currency: payment.currency,
  });
}

function sameHex(expected: string, received: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Checkout's proof that this payment was made for this order. */
export function checkoutSignatureValid(keys: RazorpayKeys, orderId: string, paymentId: string, signature: string): boolean {
  const expected = createHmac("sha256", keys.keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  return sameHex(expected, signature);
}

/** A webhook comes from Razorpay when its signature matches the raw body. No secret, no webhook. */
export function webhookSignatureValid(rawBody: string, signature: string | null): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret || !signature) return false;
  return sameHex(createHmac("sha256", secret).update(rawBody).digest("hex"), signature);
}
