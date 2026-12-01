/**
 * Buying credits. The server makes a Razorpay order for a plan or a custom amount and records it;
 * the owner pays in Razorpay's Checkout; then whichever arrives first, the browser's confirmation
 * or Razorpay's webhook, settles it. settle_payment adds the credits (and a plan's bonus) once,
 * however many times it runs. Amounts are always taken from our record, never from the browser.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { findPlan, PLANS_ON_SALE, readCustomAmount, planCredits, type Plan } from "@/lib/billing/plans";
import {
  capturePayment,
  checkoutSignatureValid,
  createOrder,
  fetchOrderPayments,
  fetchPayment,
  razorpayKeys,
  type RazorpayKeys,
  type RazorpayPayment,
} from "@/lib/billing/razorpay";
import { settlePayment } from "@/lib/billing/receipts";
import type { Database, Payment } from "@/lib/database.types";
import { SITE_NAME } from "@/landing/content";

type AdminClient = SupabaseClient<Database>;

export const PAYMENTS_NOT_SET_UP = "Online payments aren't set up yet. Please try again later.";

export type PaymentChoice = { plan: Plan } | { rupees: number };

/** What the owner chose to buy: { plan: "growth" } or { rupees: 250 }. */
export function readPaymentChoice(body: unknown): { choice: PaymentChoice } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (b.plan !== undefined) {
    if (!PLANS_ON_SALE) return { error: "Plans aren't on sale right now. Add any amount instead." };
    const plan = findPlan(b.plan);
    return plan ? { choice: { plan } } : { error: "Pick one of the plans." };
  }
  const amount = readCustomAmount(b.rupees);
  return "error" in amount ? amount : { choice: { rupees: amount.rupees } };
}

/** The options Razorpay's Checkout opens with. */
export type CheckoutStart = {
  key: string;
  orderId: string;
  amount: number;
  currency: "INR";
  name: string;
  description: string;
  prefill: { name?: string; email?: string; contact?: string };
};

export type StartResult = { ok: true; checkout: CheckoutStart } | { ok: false; error: string; status: number };

export async function startPayment(
  supabase: AdminClient,
  owner: { userId: string; businessId: string; email: string | null },
  choice: PaymentChoice
): Promise<StartResult> {
  const keys = razorpayKeys();
  if (!keys) return { ok: false, error: PAYMENTS_NOT_SET_UP, status: 503 };

  const plan = "plan" in choice ? choice.plan : null;
  const amountPaise = (plan ? plan.priceRupees : (choice as { rupees: number }).rupees) * 100;
  const credits = plan ? planCredits(plan) : amountPaise / 100;
  const description = plan ? `${plan.name} plan` : "Credits top-up";

  const order = await createOrder(keys, {
    amountPaise,
    receipt: `${owner.businessId.slice(0, 8)}-${Date.now()}`,
    notes: { business_id: owner.businessId, user_id: owner.userId, credits: String(credits), ...(plan ? { plan: plan.id } : {}) },
  });
  if (!order.ok) {
    console.error(`[Billing] Razorpay order for ${owner.businessId} failed: ${order.error}`);
    return { ok: false, error: "Couldn't start the payment. Try again in a moment.", status: 502 };
  }

  const { error } = await supabase.from("payments").insert({
    business_id: owner.businessId,
    user_id: owner.userId,
    kind: plan ? "plan" : "custom",
    plan_id: plan?.id ?? null,
    amount_paise: amountPaise,
    bonus_paise: plan ? plan.bonusCredits * 100 : 0,
    description,
    razorpay_order_id: order.data.id,
  });
  if (error) {
    console.error(`[Billing] saving order ${order.data.id} failed: ${error.message}`);
    return { ok: false, error: error.code === "42P01" ? PAYMENTS_NOT_SET_UP : "Couldn't start the payment. Try again in a moment.", status: 500 };
  }

  const { data: business } = await supabase.from("businesses").select("name, phone").eq("id", owner.businessId).maybeSingle();
  const contact = business?.phone?.replace(/^\+91/, "");
  return {
    ok: true,
    checkout: {
      key: keys.keyId,
      orderId: order.data.id,
      amount: amountPaise,
      currency: "INR",
      name: SITE_NAME,
      description: `${description}: ${credits.toLocaleString("en-IN")} credits`,
      prefill: {
        ...(business?.name ? { name: business.name } : {}),
        ...(owner.email ? { email: owner.email } : {}),
        ...(contact && /^[6-9]\d{9}$/.test(contact) ? { contact } : {}),
      },
    },
  };
}

export type SettleResult = { ok: true; payment: Payment } | { ok: false; error: string; status: number };

/**
 * Credits a payment Razorpay confirms for this order and amount. An authorized payment is
 * captured first, so we never credit money Razorpay could still hand back.
 */
async function settle(supabase: AdminClient, keys: RazorpayKeys, row: Payment, payment: RazorpayPayment): Promise<SettleResult> {
  if (payment.order_id !== row.razorpay_order_id || payment.amount !== row.amount_paise || payment.currency !== "INR") {
    console.error(`[Billing] payment ${payment.id} doesn't match order ${row.razorpay_order_id}`);
    return { ok: false, error: "That payment doesn't match this order. Contact us and we'll sort it out.", status: 409 };
  }
  if (payment.status === "authorized") {
    const captured = await capturePayment(keys, payment);
    if (!captured.ok && captured.status !== 400) return { ok: false, error: "Couldn't complete the payment. Try again in a moment.", status: 502 };
    // 400: captured already, by Razorpay's own auto-capture racing ours.
  } else if (payment.status !== "captured") {
    return { ok: false, error: "The payment hasn't gone through yet.", status: 409 };
  }

  const { data: paid, error } = await settlePayment(supabase, {
    businessId: row.business_id,
    orderId: row.razorpay_order_id,
    paymentId: payment.id,
    method: payment.method ?? "",
  });
  if (error || !paid) {
    console.error(`[Billing] settling ${row.razorpay_order_id} failed: ${error?.message ?? "no row"}`);
    return { ok: false, error: "Your payment went through, but adding the credits failed. They'll be added shortly.", status: 500 };
  }
  return { ok: true, payment: paid };
}

async function findPayment(supabase: AdminClient, orderId: string, businessId?: string): Promise<Payment | null> {
  let query = supabase.from("payments").select("*").eq("razorpay_order_id", orderId);
  if (businessId) query = query.eq("business_id", businessId);
  const { data } = await query.maybeSingle();
  return (data as Payment | null) ?? null;
}

/** Checkout's success handler, sent on by the browser: checked with Razorpay before crediting. */
export async function confirmPayment(
  supabase: AdminClient,
  businessId: string,
  proof: { orderId: string; paymentId: string; signature: string }
): Promise<SettleResult> {
  const keys = razorpayKeys();
  if (!keys) return { ok: false, error: PAYMENTS_NOT_SET_UP, status: 503 };
  if (!checkoutSignatureValid(keys, proof.orderId, proof.paymentId, proof.signature)) {
    return { ok: false, error: "That payment couldn't be checked.", status: 400 };
  }
  const row = await findPayment(supabase, proof.orderId, businessId);
  if (!row) return { ok: false, error: "That order wasn't found.", status: 404 };
  if (row.status === "paid") return { ok: true, payment: row };

  const payment = await fetchPayment(keys, proof.paymentId);
  if (!payment.ok) return { ok: false, error: "Couldn't check the payment with Razorpay. Try again in a moment.", status: 502 };
  return settle(supabase, keys, row, payment.data);
}

/**
 * A captured payment from Razorpay's webhook (payment.captured or order.paid). Orders that
 * aren't ours, or are settled already, are fine to ignore.
 */
export async function settleWebhookPayment(supabase: AdminClient, payment: RazorpayPayment): Promise<SettleResult | null> {
  const keys = razorpayKeys();
  // Without keys nothing can be checked; a 5xx makes Razorpay deliver it again later.
  if (!keys) return { ok: false, error: PAYMENTS_NOT_SET_UP, status: 503 };
  if (!payment.order_id) return null;
  const row = await findPayment(supabase, payment.order_id);
  if (!row) return null;
  if (row.status === "paid") return { ok: true, payment: row };
  return settle(supabase, keys, row, payment);
}

/**
 * Orders paid in Razorpay that neither Checkout's confirmation nor the webhook settled: a phone
 * that went to the UPI app and never came back, or a webhook that isn't reaching us. Asks
 * Razorpay about recent unpaid orders and settles any that went through. Returns how many.
 */
export async function settleMissedPayments(
  supabase: AdminClient,
  options: { businessId?: string; olderThanMs?: number; newerThanMs: number; limit: number }
): Promise<number> {
  const keys = razorpayKeys();
  if (!keys) return 0;
  const now = Date.now();
  let query = supabase
    .from("payments")
    .select("*")
    .eq("status", "created")
    .gte("created_at", new Date(now - options.newerThanMs).toISOString())
    .lte("created_at", new Date(now - (options.olderThanMs ?? 0)).toISOString())
    .order("created_at", { ascending: false })
    .limit(options.limit);
  if (options.businessId) query = query.eq("business_id", options.businessId);
  const { data } = await query;

  const results = await Promise.all(
    ((data as Payment[] | null) ?? []).map(async (row) => {
      const attempts = await fetchOrderPayments(keys, row.razorpay_order_id);
      if (!attempts.ok) return false;
      const paid = attempts.data.items.find((p) => p.status === "captured") ?? attempts.data.items.find((p) => p.status === "authorized");
      return paid ? (await settle(supabase, keys, row, paid)).ok : false;
    })
  );
  return results.filter(Boolean).length;
}
