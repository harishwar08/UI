/**
 * What credits cost and what they buy. 1 credit = ₹1. Talk time is priced by the agent's voice,
 * ₹5.50 a minute for a Natural voice and ₹6.10 for Natural Pro, billed in 10-second blocks; ringing and
 * unanswered calls are free. Owners add any amount; plans (credits and more calls at once) are off sale
 * for now (PLANS_ON_SALE).
 * Prices carry no GST: the business isn't registered for it yet (GST_RATE below).
 */

import type { CreditLedgerEntry } from "@/lib/database.types";

export type VoiceTierId = "natural" | "natural_pro";

/** Talk time is priced by the agent's voice. A voice is Natural unless voices.ts makes it Natural Pro. */
export const VOICE_TIERS: Record<VoiceTierId, { name: string; ratePaise: number }> = {
  natural: { name: "Natural", ratePaise: 550 },
  natural_pro: { name: "Natural Pro", ratePaise: 610 },
};

/** The cheapest and dearest talk rates, for prices quoted before a voice is picked. */
export const LOWEST_RATE_PAISE = VOICE_TIERS.natural.ratePaise;
export const HIGHEST_RATE_PAISE = VOICE_TIERS.natural_pro.ratePaise;

/** Both prices in a sentence: "₹5.50 a minute with a Natural voice, ₹6.10 with Natural Pro". */
export const VOICE_PRICES = `${rupeesOf(LOWEST_RATE_PAISE)} a minute with a ${VOICE_TIERS.natural.name} voice, ${rupeesOf(HIGHEST_RATE_PAISE)} with ${VOICE_TIERS.natural_pro.name}`;

/** The tier priced at this rate, for naming it next to a charge; null when no tier is. */
export function tierAtRate(ratePaise: number): VoiceTierId | null {
  return (Object.keys(VOICE_TIERS) as VoiceTierId[]).find((tier) => VOICE_TIERS[tier].ratePaise === ratePaise) ?? null;
}

/** "Natural Pro" for 800; null when no tier is priced at this rate. */
export function tierNameAtRate(ratePaise: number): string | null {
  const tier = tierAtRate(ratePaise);
  return tier ? VOICE_TIERS[tier].name : null;
}

/** "₹8" for one rate, "₹7–₹8" for two. */
export function rateLabel(low: number, high: number = low): string {
  return low === high ? rupeesOf(low) : `${rupeesOf(low)}–${rupeesOf(high)}`;
}

/** Whole minutes `credits` buy at one rate. */
export function minutesAt(credits: number, ratePaise: number): number {
  return Math.floor((credits * 100) / ratePaise);
}

/** Whole minutes `credits` buy at the dearest rate and at the cheapest: "144–163". */
export function minutesRange(credits: number): string {
  const at = (ratePaise: number) => minutesAt(credits, ratePaise).toLocaleString("en-IN");
  return `${at(HIGHEST_RATE_PAISE)}–${at(LOWEST_RATE_PAISE)}`;
}

/** "₹7", "₹10.50": a price in paise as owners read it. */
function rupeesOf(paise: number): string {
  const rupees = paise / 100;
  return `₹${Number.isInteger(rupees) ? rupees : rupees.toFixed(2)}`;
}

/** Talk time is billed in blocks of this many seconds: a 45 s call is billed as 50 s. */
export const BLOCK_SECONDS = 10;

/** Free credits a new account starts with, in rupees. */
export const SIGNUP_CREDITS = 20;

/** Holds the business id once its owner closes the free-credits welcome, so it stays closed. */
export const WELCOME_CLOSED_COOKIE = "rf_welcome_closed";

/** A custom top-up, in rupees. */
export const CUSTOM_MIN_RUPEES = 49;
export const CUSTOM_MAX_RUPEES = 5000;
export const CUSTOM_SUGGESTIONS = [100, 500, 1000, 2000] as const;

/** 0 until the business registers for GST; receipts say so. */
export const GST_RATE = 0;

export type PlanId = "starter" | "growth" | "business";

export type Plan = {
  id: PlanId;
  name: string;
  priceRupees: number;
  bonusCredits: number;
  /** How many of the business's campaign calls can ring at the same time. */
  callsAtOnce: number;
  recommended?: boolean;
};

/**
 * Off since 2026-10-29: owners only add any amount, priced by voice. PLANS stays for payments already made
 * (a bought plan still sets calls at once) and for `npm run credits:add -- --plan`.
 */
export const PLANS_ON_SALE = false;

export const PLANS: readonly Plan[] = [
  { id: "starter", name: "Starter", priceRupees: 999, bonusCredits: 0, callsAtOnce: 1 },
  { id: "growth", name: "Growth", priceRupees: 4999, bonusCredits: 0, callsAtOnce: 2, recommended: true },
  { id: "business", name: "Business", priceRupees: 9999, bonusCredits: 0, callsAtOnce: 3 },
];

/** Calls at once without any plan: top-ups alone. */
export const BASE_CALLS_AT_ONCE = 1;

export function findPlan(id: unknown): Plan | null {
  return PLANS.find((plan) => plan.id === id) ?? null;
}

/** The credits a plan adds in all: what's paid plus the bonus. */
export function planCredits(plan: Plan): number {
  return plan.priceRupees + plan.bonusCredits;
}

/** Seconds of talk rounded up to whole blocks; 0 for a call nobody answered. */
export function billedSeconds(seconds: number): number {
  return Math.ceil(Math.max(0, seconds) / BLOCK_SECONDS) * BLOCK_SECONDS;
}

/** The charge for a call that lasted this many seconds, in paise. */
export function talkCharge(seconds: number, ratePerMinutePaise: number): number {
  return Math.ceil((billedSeconds(seconds) * ratePerMinutePaise) / 60);
}

/** "1 min 30 s", "30 s", "2 min". */
export function formatTalkTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (!minutes) return `${rest} s`;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/** Rupees to whole credits for a custom top-up, or why the amount won't do. */
export function readCustomAmount(value: unknown): { rupees: number } | { error: string } {
  const rupees = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[₹,\s]/g, "")) : NaN;
  if (!Number.isInteger(rupees)) return { error: "Enter a whole number of rupees." };
  if (rupees < CUSTOM_MIN_RUPEES) return { error: `The smallest top-up is ₹${CUSTOM_MIN_RUPEES}.` };
  if (rupees > CUSTOM_MAX_RUPEES)
    return { error: `The largest top-up is ₹${CUSTOM_MAX_RUPEES.toLocaleString("en-IN")}. For more, ${PLANS_ON_SALE ? "pick a plan or " : ""}top up again.` };
  return { rupees };
}

/** How each kind of credit or charge is named to owners. */
export const LEDGER_LABELS: Record<CreditLedgerEntry["kind"], string> = {
  topup: "Credits bought",
  bonus: "Plan bonus",
  signup: "Free credits",
  call_charge: "Call",
  test_call: "Test call",
  number_rent: "Phone number",
  adjustment: "Adjustment",
};
