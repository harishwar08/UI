import Link from "next/link";
import type { ReactNode } from "react";

import { SIGNUPS_OPEN } from "@/lib/auth/signups";
import {
  BASE_CALLS_AT_ONCE,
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
  minutesAt,
  minutesRange,
  planCredits,
  rateLabel,
  type VoiceTierId,
} from "@/lib/billing/plans";
import { tierVoices } from "@/lib/studio/voices";
import { SetupRequestButton } from "@/landing/setup-request/SetupRequestDialog";
import { Badge } from "@/landing/ui/Badge";
import { BRAND_BUTTON } from "@/landing/ui/buttons";

const CARD = "flex flex-col rounded-[22px] border p-[clamp(22px,2.6vw,30px)]";

/** The outlined pill beside BRAND_BUTTON, for the cards that aren't recommended. */
const OUTLINE_BUTTON =
  "inline-flex min-h-[46px] items-center justify-center rounded-full border border-(--lp-line-strong) bg-white px-5 py-3 text-base font-semibold text-(--lp-text) transition-colors hover:border-(--lp-brand) hover:text-(--lp-brand) focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-(--lp-brand)";

/** A card's button: sign-up, or while sign-ups are closed (src/lib/auth/signups.ts), the setup request form. */
function StartButton({ className, children }: { className: string; children?: ReactNode }) {
  return SIGNUPS_OPEN ? (
    <Link href="/signup" className={className}>
      Start free {children}
    </Link>
  ) : (
    <SetupRequestButton className={className}>Get started {children}</SetupRequestButton>
  );
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
/** "₹7–₹8 a minute": talk is priced by the agent's voice, which isn't picked yet here. */
const RATES = `${rateLabel(LOWEST_RATE_PAISE, HIGHEST_RATE_PAISE)} a minute`;
/** What a minute really costs once a plan's bonus credits are counted, in the cheapest and dearest voice. */
const perMinute = (price: number, credits: number) =>
  [LOWEST_RATE_PAISE, HIGHEST_RATE_PAISE].map((paise) => `₹${((price * paise) / 100 / credits).toFixed(2)}`).join("–");
const callsAtOnce = (n: number) => `${n} ${n === 1 ? "call" : "calls"} at once`;

// While plans are off sale, a card per voice tier, cheapest first, each with what this many rupees buys in it.
const TIERS: VoiceTierId[] = ["natural", "natural_pro"];
const EXAMPLE_RUPEES = 1000;

function Points({ items }: { items: string[] }) {
  return (
    <ul className="mt-5 flex flex-1 flex-col gap-2.5 text-[15px] leading-[1.5] text-(--lp-body)">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-(--lp-brand)" />
          {item}
        </li>
      ))}
    </ul>
  );
}

/** The voice prices or plans, from the same numbers the dashboard sells and charges by (src/lib/billing/plans.ts). */
export function Pricing() {
  return (
    <section id="pricing" className="mx-auto max-w-[1330px] px-(--lp-gutter) pt-[clamp(76px,11vw,160px)]">
      <div className="mx-auto max-w-[820px] text-center">
        <Badge>Pricing</Badge>
        <h2 className="mt-5 text-balance font-(family-name:--font-inter-tight) text-[clamp(34px,4.4vw,60px)] font-medium leading-[1.08] tracking-[-0.045em]">
          Pay only for the minutes your agent talks.
        </h2>
        <p className="mt-5 text-pretty text-[clamp(16px,1.6vw,18px)] leading-[1.65] text-(--lp-body)">
          {VOICE_PRICES}, billed in {BLOCK_SECONDS}-second blocks. Ringing and unanswered calls are free. Every new account starts with {SIGNUP_CREDITS} free credits, and 1 credit is ₹1.
        </p>
      </div>

      <ul className="mt-[clamp(40px,6vw,72px)] grid gap-[clamp(10px,1.2vw,14px)] [grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))]">
        {!PLANS_ON_SALE
          ? TIERS.map((tier) => (
              <li key={tier} className={`${CARD} border-(--lp-line) bg-white`}>
                <h3 className="text-[clamp(18px,1.5vw,20px)] font-medium tracking-[-0.01em]">{VOICE_TIERS[tier].name} voice</h3>
                <p className="mt-4 font-(family-name:--font-inter-tight) text-[clamp(34px,3.4vw,44px)] font-medium tracking-[-0.04em]">
                  {rateLabel(VOICE_TIERS[tier].ratePaise)}
                </p>
                <p className="text-sm text-(--lp-muted)">a minute of talk</p>
                <Points
                  items={[
                    tierVoices(tier),
                    `${rupees(EXAMPLE_RUPEES)} buys about ${minutesAt(EXAMPLE_RUPEES, VOICE_TIERS[tier].ratePaise).toLocaleString("en-IN")} minutes`,
                  ]}
                />
                <StartButton className={`mt-7 ${OUTLINE_BUTTON}`} />
              </li>
            ))
          : PLANS.map((plan) => {
              const credits = planCredits(plan);
              return (
                <li
                  key={plan.id}
                  className={`${CARD} ${plan.recommended ? "border-(--lp-brand) bg-white shadow-[0_12px_40px_rgb(31_78_240/0.14)]" : "border-(--lp-line) bg-white"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[clamp(18px,1.5vw,20px)] font-medium tracking-[-0.01em]">{plan.name}</h3>
                    {plan.recommended ? (
                      <span className="rounded-full bg-(--lp-brand-tint) px-2.5 py-1 text-[13px] font-semibold text-(--lp-brand)">Recommended</span>
                    ) : null}
                  </div>
                  <p className="mt-4 font-(family-name:--font-inter-tight) text-[clamp(34px,3.4vw,44px)] font-medium tracking-[-0.04em]">
                    {rupees(plan.priceRupees)}
                  </p>
                  <p className="text-sm text-(--lp-muted)">
                    {plan.bonusCredits ? `Works out to ${perMinute(plan.priceRupees, credits)} a minute` : RATES}
                  </p>
                  <Points
                    items={[
                      `${credits.toLocaleString("en-IN")} credits${plan.bonusCredits ? `, ${plan.bonusCredits.toLocaleString("en-IN")} of them free` : ""}`,
                      `About ${minutesRange(credits)} minutes of talk`,
                      callsAtOnce(plan.callsAtOnce),
                    ]}
                  />
                  <StartButton className={`mt-7 ${plan.recommended ? BRAND_BUTTON : OUTLINE_BUTTON}`}>
                    {plan.recommended ? <span aria-hidden>›</span> : null}
                  </StartButton>
                </li>
              );
            })}
        <li className={`${CARD} border-transparent bg-(--lp-brand-tint)`}>
          <h3 className="text-[clamp(18px,1.5vw,20px)] font-medium tracking-[-0.01em]">Any amount</h3>
          <p className="mt-4 font-(family-name:--font-inter-tight) text-[clamp(34px,3.4vw,44px)] font-medium tracking-[-0.04em]">
            {rupees(CUSTOM_MIN_RUPEES)}+
          </p>
          <p className="text-sm text-(--lp-muted)">{RATES}</p>
          <Points
            items={[
              `Top up from ${rupees(CUSTOM_MIN_RUPEES)} to ${rupees(CUSTOM_MAX_RUPEES)}`,
              PLANS_ON_SALE ? "One credit for every rupee, no plan needed" : "One credit for every rupee",
              callsAtOnce(BASE_CALLS_AT_ONCE),
            ]}
          />
          <StartButton className={`mt-7 ${PLANS_ON_SALE ? OUTLINE_BUTTON : BRAND_BUTTON}`}>
            {PLANS_ON_SALE ? null : <span aria-hidden>›</span>}
          </StartButton>
        </li>
      </ul>

      <p className="mx-auto mt-6 max-w-[820px] text-center text-[15px] leading-[1.6] text-(--lp-muted)">
        Pay by UPI, card or net banking. Nothing renews on its own, and no GST is added. Test calls to your own phone use
        credits; talking to your agent in the browser is free.{" "}
        <Link href="/pricing" className="text-(--lp-brand) hover:text-(--lp-link-hover)">
          Full pricing
        </Link>{" "}
        ·{" "}
        <Link href="/refunds" className="text-(--lp-brand) hover:text-(--lp-link-hover)">
          Refund policy
        </Link>
      </p>
    </section>
  );
}
