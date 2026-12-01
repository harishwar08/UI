import type { Metadata } from "next";
import Link from "next/link";

import { TierBadge } from "@/components/billing/TierBadge";
import { LegalPage, List, Section } from "@/components/legal/LegalPage";
import { formatRupees } from "@/lib/billing/credits";
import {
  BLOCK_SECONDS,
  CUSTOM_MAX_RUPEES,
  CUSTOM_MIN_RUPEES,
  HIGHEST_RATE_PAISE,
  LOWEST_RATE_PAISE,
  PLANS,
  PLANS_ON_SALE,
  SIGNUP_CREDITS,
  VOICE_PRICES,
  VOICE_TIERS,
  billedSeconds,
  formatTalkTime,
  minutesRange,
  planCredits,
  rateLabel,
  talkCharge,
  type VoiceTierId,
} from "@/lib/billing/plans";
import { DEFAULT_VOICE_ID } from "@/lib/studio/agent-config";
import { TELUGU_VOICES, tierVoices } from "@/lib/studio/voices";
import { COMPANY_NAME, CONTACT, SITE_NAME } from "@/landing/content";

export const metadata: Metadata = {
  title: `Pricing · ${SITE_NAME}`,
  description: `${SITE_NAME} pricing: from ${rateLabel(LOWEST_RATE_PAISE)} a minute of talk (${rateLabel(HIGHEST_RATE_PAISE)} for ${VOICE_TIERS.natural_pro.name} voices), ${SIGNUP_CREDITS} free credits to start, and ${PLANS_ON_SALE ? `plans from ₹${PLANS[0].priceRupees}` : `top-ups from ₹${CUSTOM_MIN_RUPEES}`}.`,
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
/** Kept on one line: "1 min 10 s" split after the 1 reads wrong. */
const unbroken = (text: string) => text.replace(/ /g, "\u00a0");

/** The worked example: a 1 min 5 s call. */
const EXAMPLE_SECONDS = 65;

// Cheapest first, as the prices are quoted.
const TIERS: VoiceTierId[] = ["natural", "natural_pro"];

const defaultVoice = TELUGU_VOICES.find((v) => v.id === DEFAULT_VOICE_ID);

/** The public price list, from the same numbers the dashboard charges and sells by. */
export default function PricingPage() {
  return (
    <LegalPage title="Pricing" updated="29 October 2026">
      <p>
        You pay only for the time your agents spend talking: {VOICE_PRICES}. One credit is worth ₹1. Every new account starts
        with {SIGNUP_CREDITS} free credits to try it. After that, {PLANS_ON_SALE ? "buy a plan or " : ""}add any amount you like.
      </p>

      {PLANS_ON_SALE ? (
        <div className="grid gap-3 pt-4 sm:grid-cols-3">
          {PLANS.map((plan) => (
            <div key={plan.id} className={`rounded-2xl border bg-surface p-5 ${plan.recommended ? "border-accent" : "border-border"}`}>
              <p className="text-sm font-semibold text-ink">{plan.name}</p>
              <p className="mt-2 font-display text-3xl font-semibold text-ink">{rupees(plan.priceRupees)}</p>
              <ul className="mt-3 space-y-1 text-sm">
                <li>
                  {planCredits(plan).toLocaleString("en-IN")} credits
                  {plan.bonusCredits ? `, ${plan.bonusCredits.toLocaleString("en-IN")} of them free` : ""}
                </li>
                <li>About {minutesRange(planCredits(plan))} {unbroken("minutes of talk")}</li>
                <li>
                  {plan.callsAtOnce} {plan.callsAtOnce === 1 ? "call" : "calls"} at once
                </li>
              </ul>
            </div>
          ))}
        </div>
      ) : null}

      <Section title={PLANS_ON_SALE ? "Or add any amount" : "Adding credits"}>
        <p>
          Top up with anything from {rupees(CUSTOM_MIN_RUPEES)} to {rupees(CUSTOM_MAX_RUPEES)}, one credit for every rupee,
          as often as you like.{" "}
          {PLANS_ON_SALE ? "No plan is needed first. Accounts without a plan make one call at a time." : "Your agents make one call at a time."}
        </p>
      </Section>

      <Section title="What uses credits">
        <List>
          <li>
            Connected calls, billed in {BLOCK_SECONDS}-second blocks: {VOICE_PRICES}. A {unbroken(formatTalkTime(EXAMPLE_SECONDS))} call
            counts as {unbroken(formatTalkTime(billedSeconds(EXAMPLE_SECONDS)))}, so it costs{" "}
            {formatRupees(talkCharge(EXAMPLE_SECONDS, LOWEST_RATE_PAISE))}, or{" "}
            {formatRupees(talkCharge(EXAMPLE_SECONDS, HIGHEST_RATE_PAISE))} with {VOICE_TIERS.natural_pro.name}.
          </li>
          <li>Test calls to your own phone while you build an agent, at the rate of the agent&rsquo;s voice.</li>
        </List>
      </Section>

      <Section title="Which voice costs what">
        <p>The price of talk time depends on the voice your agent speaks with. You pick it when you build the agent, and can change it any time.</p>
        <ul className="space-y-3">
          {TIERS.map((tier) => {
            const which = tierVoices(tier);
            if (!which) return null;
            return (
              <li key={tier} className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-3">
                <span className="flex shrink-0 items-center gap-2 sm:w-56">
                  <TierBadge tier={tier} />
                  <span className="text-sm font-semibold text-ink">{rateLabel(VOICE_TIERS[tier].ratePaise)} a minute</span>
                </span>
                <span>{which}.</span>
              </li>
            );
          })}
        </ul>
        {defaultVoice ? (
          <p>
            New Telugu agents start with {defaultVoice.name}, a {VOICE_TIERS[defaultVoice.tier].name} voice.
          </p>
        ) : null}
      </Section>

      <Section title="What's free">
        <List>
          <li>Ringing, and calls nobody answers.</li>
          <li>Talking to your agent in the browser while you build it.</li>
          <li>Building, training and editing agents, and your dashboard.</li>
        </List>
      </Section>

      <Section title="Paying">
        <p>
          Pay in your dashboard by UPI, card, net banking or wallet, through Razorpay. Credits are added to your account as
          soon as the payment goes through, with a receipt you can download. Nothing renews or charges you on its own. Prices
          are in Indian rupees; {COMPANY_NAME} isn&rsquo;t registered for GST, so no GST is added.
        </p>
        <p>
          Read our <Link href="/refunds">refund policy</Link>. Questions about pricing:{" "}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </Section>
    </LegalPage>
  );
}
