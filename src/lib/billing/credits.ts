import type { SupabaseClient } from "@supabase/supabase-js";

import {
  BASE_CALLS_AT_ONCE,
  billedSeconds,
  findPlan,
  formatTalkTime,
  SIGNUP_CREDITS,
  talkCharge,
  tierNameAtRate,
  VOICE_TIERS,
  type Plan,
} from "@/lib/billing/plans";
import { agentRatePaise } from "@/lib/billing/rates";
import { isTestAccount } from "@/lib/billing/receipts";
import type { Database } from "@/lib/database.types";

type AdminClient = SupabaseClient<Database>;

/**
 * Charges are always recorded, but calls are only blocked for low balance once
 * BILLING_ENFORCED=true — so turning billing on is a deliberate switch, not a
 * side effect of deploying this code.
 */
export function isBillingEnforced(): boolean {
  return process.env.BILLING_ENFORCED?.trim().toLowerCase() === "true";
}

/**
 * Billing as it applies to one business: our own test accounts (TEST_ACCOUNT_IDS) are never
 * stopped for balance, though their calls are still charged and shown in their history.
 */
export function isBillingEnforcedFor(businessId: string): boolean {
  return isBillingEnforced() && !isTestAccount(businessId);
}

export function formatRupees(paise: number): string {
  // A balance can dip below zero when a call outlasts the remaining credit.
  const rupees = Math.abs(paise) / 100;
  const amount = rupees.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${paise < 0 ? "−" : ""}₹${amount}`;
}

export async function getBalancePaise(supabase: AdminClient, businessId: string): Promise<number> {
  const { data } = await supabase
    .from("business_balances")
    .select("balance_paise")
    .eq("business_id", businessId)
    .maybeSingle();
  return Number(data?.balance_paise ?? 0);
}

export const OUT_OF_CREDITS = "Out of call credits. Buy credits to resume calling.";

// A call still "dispatched" after this long lost its result; it no longer holds back credit.
const IN_FLIGHT_WITHIN_MS = 30 * 60_000;

/**
 * How many of the business's calls are ringing or talking now, not charged yet. `excludeAttemptId`
 * leaves out the call being checked, when its row is already saved (the engine's fallback).
 */
async function callsInFlight(supabase: AdminClient, businessId: string, excludeAttemptId?: string): Promise<number> {
  let query = supabase
    .from("call_attempts")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .eq("status", "dispatched")
    .gte("created_at", new Date(Date.now() - IN_FLIGHT_WITHIN_MS).toISOString());
  if (excludeAttemptId) query = query.neq("id", excludeAttemptId);
  const { count, error } = await query;
  // Unreadable counts as none, as the check did before it counted them.
  return error ? 0 : (count ?? 0);
}

/**
 * At least one minute at `ratePaise`, the rate of the voice about to call, must remain, so a call
 * never starts on an empty wallet. Calls already in flight are charged only when they end, so a
 * minute is held back for each of them too: a campaign dialling several at once can't take the
 * balance far below zero.
 */
export async function canPlaceCall(
  supabase: AdminClient,
  businessId: string,
  ratePaise: number,
  options: { excludeAttemptId?: string } = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isBillingEnforcedFor(businessId)) return { ok: true };

  const [balance, inFlight] = await Promise.all([
    getBalancePaise(supabase, businessId),
    callsInFlight(supabase, businessId, options.excludeAttemptId),
  ]);
  return balance >= ratePaise * (inFlight + 1) ? { ok: true } : { ok: false, error: OUT_OF_CREDITS };
}

/** A charge's ledger note, naming the voice's tier when the rate is a tier's: "1 min 30 s call, Natural Pro". */
export function chargeNote(what: string, ratePaise: number): string {
  const tier = tierNameAtRate(ratePaise);
  return tier ? `${what}, ${tier}` : what;
}

/**
 * Bills a finished call: a connected call's talk time in whole blocks, nothing for ring
 * time or unanswered calls, at the rate kept on the call when it started. A call without one
 * (placed before phase 47, or its rate wasn't saved) is priced from `employeeId`'s live voice, the
 * agent that took it, else as Natural. The unique call_attempt_id on the ledger makes a
 * redelivered webhook a no-op instead of a second charge.
 */
export async function chargeCall(supabase: AdminClient, callAttemptId: string, employeeId: string | null) {
  // "*" so a database without phase 47's columns still reads the call.
  const { data: attempt } = await supabase.from("call_attempts").select("*").eq("id", callAttemptId).maybeSingle();
  if (!attempt || attempt.charge_paise !== null) return;

  const seconds = billedSeconds(attempt.status === "connected" ? attempt.duration ?? 0 : 0);
  // The agent is read only for a call with talk to bill and no rate of its own.
  const rate =
    attempt.rate_per_minute_paise ??
    (seconds && employeeId ? await agentRatePaise(supabase, employeeId, "published") : VOICE_TIERS.natural.ratePaise);
  const charge = talkCharge(seconds, rate);

  if (charge > 0) {
    const { error } = await supabase.from("credit_ledger").insert({
      business_id: attempt.business_id,
      kind: "call_charge",
      amount_paise: -charge,
      call_attempt_id: attempt.id,
      note: chargeNote(`${formatTalkTime(seconds)} call`, rate),
    });
    // 23505: this call was already charged by an earlier delivery of the webhook.
    if (error && error.code !== "23505") throw error;
  }

  await supabase
    .from("call_attempts")
    .update({ billed_seconds: seconds, billed_minutes: Math.ceil(seconds / 60), charge_paise: charge })
    .eq("id", attempt.id);
}

/**
 * A new account's free credits, once per business. Never fails sign-up: an account that
 * missed them (say, before the database had the ledger's ref) can be granted them later.
 */
export async function grantSignupCredits(supabase: AdminClient, businessId: string) {
  const grant = () =>
    supabase.from("credit_ledger").upsert(
      {
        business_id: businessId,
        kind: "signup",
        amount_paise: SIGNUP_CREDITS * 100,
        ref: `signup:${businessId}`,
        note: "Free credits to try the platform",
      },
      { onConflict: "ref", ignoreDuplicates: true }
    );
  // Once more on a passing failure: nothing else grants them after sign-up.
  const { error } = (await grant()).error ? await grant() : { error: null };
  if (error) console.error(`[Billing] sign-up credits for ${businessId} failed: ${error.message}`);
}

/** True while the business has its free credits and nothing else yet: no call, test call or top-up. */
export async function hasOnlySignupCredits(supabase: AdminClient, businessId: string): Promise<boolean> {
  const { data, error } = await supabase.from("credit_ledger").select("kind").eq("business_id", businessId).limit(2);
  return !error && data?.length === 1 && data[0]!.kind === "signup";
}

/** The biggest plan the business has bought, or null on top-ups alone. */
export async function bestPlan(supabase: AdminClient, businessId: string): Promise<Plan | null> {
  const { data } = await supabase
    .from("payments")
    .select("plan_id")
    .eq("business_id", businessId)
    .eq("status", "paid")
    .eq("kind", "plan");
  const bought = (data ?? []).map((p) => findPlan(p.plan_id)).filter((plan): plan is Plan => plan !== null);
  return bought.sort((a, b) => b.callsAtOnce - a.callsAtOnce)[0] ?? null;
}

/**
 * How many of the business's campaign calls may ring at once: what the biggest plan it bought
 * allows, else one. Only limits calls once billing is enforced.
 */
export async function callsAtOnce(supabase: AdminClient, businessId: string): Promise<number | null> {
  if (!isBillingEnforcedFor(businessId)) return null;
  return (await bestPlan(supabase, businessId))?.callsAtOnce ?? BASE_CALLS_AT_ONCE;
}
