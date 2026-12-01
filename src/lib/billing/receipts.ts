/**
 * Receipt numbers. Real customers get RF-000001, RF-000002… from the database's own counter, in
 * settle_payment. Test accounts, listed by id in TEST_ACCOUNT_IDS (comma-separated, no database
 * change), get TF-000001, TF-000002… counted on their own here, so testing never uses up or skips
 * a real customer's number.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Payment } from "@/lib/database.types";

type AdminClient = SupabaseClient<Database>;

function testAccountIds(): Set<string> {
  return new Set(
    (process.env.TEST_ACCOUNT_IDS ?? "")
      .split(",")
      .map((id) => id.trim().toLowerCase())
      .filter(Boolean)
  );
}

/** True for our own test accounts: their payments get TF receipts. */
export function isTestAccount(businessId: string): boolean {
  return testAccountIds().has(businessId.toLowerCase());
}

type Settled = { data: Payment | null; error: { message: string } | null };

/**
 * Marks the order paid with a receipt and adds its credits (and any bonus) once, however many
 * times it runs: settle_payment for real customers, the same steps with a TF number for test ones.
 */
export async function settlePayment(
  supabase: AdminClient,
  input: { businessId: string; orderId: string; paymentId: string; method: string }
): Promise<Settled> {
  if (!isTestAccount(input.businessId)) {
    const { data, error } = await supabase.rpc("settle_payment", { p_order_id: input.orderId, p_payment_id: input.paymentId, p_method: input.method });
    return { data: (data as Payment[] | null)?.[0] ?? null, error };
  }
  return settleTestPayment(supabase, input);
}

async function nextTestReceipt(supabase: AdminClient): Promise<string> {
  const { data } = await supabase
    .from("payments")
    .select("receipt_number")
    .like("receipt_number", "TF-%")
    .order("receipt_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const last = Number((data?.receipt_number ?? "TF-0").slice(3)) || 0;
  const n = String(last + 1);
  return `TF-${n.padStart(Math.max(6, n.length), "0")}`;
}

async function settleTestPayment(supabase: AdminClient, input: { orderId: string; paymentId: string; method: string }): Promise<Settled> {
  let paid: Payment | null = null;
  // The update only touches an unpaid order, so a second run finds nothing to update and reads the
  // paid row below. Two test orders taking the same number at once: the unique receipt refuses one,
  // which tries the next number.
  for (let attempt = 0; attempt < 3 && !paid; attempt++) {
    const receipt = await nextTestReceipt(supabase);
    const { data, error } = await supabase
      .from("payments")
      .update({ status: "paid", razorpay_payment_id: input.paymentId, method: input.method, paid_at: new Date().toISOString(), receipt_number: receipt })
      .eq("razorpay_order_id", input.orderId)
      .neq("status", "paid")
      .select("*")
      .maybeSingle();
    if (error && error.code === "23505") continue;
    if (error) return { data: null, error };
    if (!data) break;
    paid = data as Payment;
  }
  if (!paid) {
    const { data } = await supabase.from("payments").select("*").eq("razorpay_order_id", input.orderId).eq("status", "paid").maybeSingle();
    if (!data) return { data: null, error: { message: "Order not found or no receipt number free" } };
    paid = data as Payment;
  }

  const rows: Database["public"]["Tables"]["credit_ledger"]["Insert"][] = [
    { business_id: paid.business_id, kind: "topup", amount_paise: paid.amount_paise, payment_id: paid.id, ref: `payment:${paid.id}`, note: `${paid.description} · receipt ${paid.receipt_number}` },
  ];
  if (paid.bonus_paise > 0) {
    rows.push({ business_id: paid.business_id, kind: "bonus", amount_paise: paid.bonus_paise, payment_id: paid.id, ref: `bonus:${paid.id}`, note: `${paid.description} bonus` });
  }
  const { error } = await supabase.from("credit_ledger").upsert(rows, { onConflict: "ref", ignoreDuplicates: true });
  return error ? { data: null, error } : { data: paid, error: null };
}
