/**
 * One account in full for the admin portal: the business, its owner and team, agents, numbers,
 * campaigns, money and recent calls. Columns are named one by one, so secrets such as a
 * connected number's SIP password never leave the server.
 */

import { randomBytes } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { getBalancePaise } from "@/lib/billing/credits";
import { isTestAccount, settlePayment } from "@/lib/billing/receipts";
import type { Database } from "@/lib/database.types";

type AdminClient = SupabaseClient<Database>;

export type AccountDetail = Awaited<ReturnType<typeof readAccountDetail>>;

export async function readAccountDetail(supabase: AdminClient, businessId: string) {
  const { data: business } = await supabase
    .from("businesses")
    .select("id, name, industry, phone, email, status, account_type, uses_platform_number, website, description, created_at")
    .eq("id", businessId)
    .maybeSingle();
  if (!business) return null;

  const [members, employees, configs, numbers, campaigns, contacts, ledger, payments, leads, balancePaise] = await Promise.all([
    supabase.from("business_members").select("user_id, role, created_at").eq("business_id", businessId),
    supabase.from("ai_employees").select("id, name, status, created_at").eq("business_id", businessId).order("created_at"),
    supabase.from("agent_configs").select("ai_employee_id, published_at, has_unpublished_changes, runtime").eq("business_id", businessId),
    supabase.from("phone_numbers").select("id, number, source, status, channels, ai_employee_id, monthly_rent_paise, next_rent_at, incoming_on, last_used_at, created_at").eq("business_id", businessId),
    supabase.from("campaigns").select("id, name, status, ai_employee_id, max_concurrent, started_at, completed_at, created_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(20),
    supabase.from("campaign_contacts").select("campaign_id, status").eq("business_id", businessId).limit(20000),
    supabase.from("credit_ledger").select("id, kind, amount_paise, note, ref, created_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(25),
    supabase.from("payments").select("id, kind, plan_id, amount_paise, status, method, receipt_number, paid_at, created_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(10),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("business_id", businessId),
    getBalancePaise(supabase, businessId).catch(() => 0),
  ]);

  const userIds = (members.data ?? []).map((m) => m.user_id);
  const { data: profiles } = userIds.length ? await supabase.from("profiles").select("id, email, full_name, user_type").in("id", userIds) : { data: [] };
  const profileOf = new Map((profiles ?? []).map((p) => [p.id, p]));
  // Last sign-in lives in Supabase Auth, not in our tables.
  const lastSignIn = new Map<string, string | null>();
  await Promise.all(
    userIds.map(async (id) => {
      const { data } = await supabase.auth.admin.getUserById(id);
      lastSignIn.set(id, data.user?.last_sign_in_at ?? null);
    })
  );

  const configOf = new Map((configs.data ?? []).map((c) => [c.ai_employee_id, c]));
  const agentName = new Map((employees.data ?? []).map((e) => [e.id, e.name]));
  const contactCounts = new Map<string, Record<string, number>>();
  for (const c of contacts.data ?? []) {
    const counts = contactCounts.get(c.campaign_id) ?? {};
    counts[c.status] = (counts[c.status] ?? 0) + 1;
    contactCounts.set(c.campaign_id, counts);
  }

  return {
    business,
    isTest: isTestAccount(businessId),
    balancePaise,
    leadCount: leads.count ?? 0,
    members: (members.data ?? []).map((m) => {
      const p = profileOf.get(m.user_id);
      return { userId: m.user_id, role: m.role, email: p?.email ?? null, name: p?.full_name ?? null, userType: p?.user_type ?? null, lastSignIn: lastSignIn.get(m.user_id) ?? null, joined: m.created_at };
    }),
    agents: (employees.data ?? []).map((e) => {
      const c = configOf.get(e.id);
      return { id: e.id, name: e.name, status: e.status, live: !!c?.published_at, publishedAt: c?.published_at ?? null, unpublishedChanges: !!c?.has_unpublished_changes, runtime: c?.runtime ?? null };
    }),
    numbers: (numbers.data ?? []).map((n) => ({ ...n, agentName: n.ai_employee_id ? (agentName.get(n.ai_employee_id) ?? null) : null })),
    campaigns: (campaigns.data ?? []).map((c) => ({ ...c, agentName: c.ai_employee_id ? (agentName.get(c.ai_employee_id) ?? null) : null, contacts: contactCounts.get(c.id) ?? {} })),
    ledger: ledger.data ?? [],
    payments: payments.data ?? [],
  };
}

export const CREDIT_METHODS = ["upi", "bank", "cash"] as const;
export type CreditMethod = (typeof CREDIT_METHODS)[number];

/**
 * Credits a payment the client made to us directly, exactly as `npm run credits:add` does: stored
 * like a Razorpay order and settled the same way, so the client gets a receipt (TF for a test account).
 */
export async function addCredits(
  supabase: AdminClient,
  input: { businessId: string; rupees: number; method: CreditMethod; ref: string | null; userId: string }
): Promise<{ ok: true; receipt: string | null; balancePaise: number } | { ok: false; error: string }> {
  if (!Number.isInteger(input.rupees) || input.rupees < 1 || input.rupees > 100_000) return { ok: false, error: "Enter a whole amount from ₹1 to ₹1,00,000." };
  if (!CREDIT_METHODS.includes(input.method)) return { ok: false, error: "Pick UPI, bank or cash." };
  const ref = input.ref?.trim().replace(/[^\w-]/g, "") || null;

  const orderId = `manual_${randomBytes(8).toString("hex")}`;
  const { error: insertError } = await supabase.from("payments").insert({
    business_id: input.businessId,
    user_id: input.userId,
    kind: "custom",
    plan_id: null,
    amount_paise: input.rupees * 100,
    bonus_paise: 0,
    description: "Credits top-up",
    razorpay_order_id: orderId,
  });
  if (insertError) return { ok: false, error: `Couldn't record the payment: ${insertError.message}` };

  const { data: paid, error } = await settlePayment(supabase, {
    businessId: input.businessId,
    orderId,
    paymentId: ref ? `manual_ref_${ref}` : `manual_${randomBytes(6).toString("hex")}`,
    method: input.method,
  });
  if (error || !paid) {
    await supabase.from("payments").delete().eq("razorpay_order_id", orderId);
    return { ok: false, error: `Crediting failed, nothing was added${error ? `: ${error.message}` : ""}.` };
  }
  return { ok: true, receipt: paid.receipt_number, balancePaise: await getBalancePaise(supabase, input.businessId) };
}

/**
 * Free credits from the admin, for a client trying the platform or to clear a test account's
 * debt: straight onto the ledger as an adjustment, with no payment and no receipt, since no money
 * changed hands. The owner sees it in their credit history under the note.
 */
export async function grantFreeCredits(
  supabase: AdminClient,
  input: { businessId: string; rupees: number; note: string | null; adminEmail: string }
): Promise<{ ok: true; balancePaise: number } | { ok: false; error: string }> {
  if (!Number.isInteger(input.rupees) || input.rupees < 1 || input.rupees > 100_000) return { ok: false, error: "Enter a whole amount from ₹1 to ₹1,00,000." };
  const note = input.note?.trim().slice(0, 120) || "Free credits from Repeat Free";
  const { error } = await supabase.from("credit_ledger").insert({
    business_id: input.businessId,
    kind: "adjustment",
    amount_paise: input.rupees * 100,
    ref: `admin_free:${randomBytes(8).toString("hex")}`,
    note,
  });
  if (error) return { ok: false, error: `Couldn't add the credits: ${error.message}` };
  console.info(`[Admin] ${input.adminEmail} gave ₹${input.rupees} free credits to ${input.businessId}`);
  return { ok: true, balancePaise: await getBalancePaise(supabase, input.businessId) };
}
