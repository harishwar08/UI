"use client";

import { TriangleAlert, Wallet } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { CONTACT } from "@/landing/content";

import { rise } from "../motion";
import { AskButton, PageHeader } from "../shell/PageHeader";
import { useShell } from "../shell/ShellContext";
import { buttonClass, ButtonLink } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { RechargeDialog } from "../usage/RechargeDialog";
import { PLAN_CARDS, type PlanCard } from "./data";
import { PlanCards } from "./PlanCards";

const SALES = `mailto:${CONTACT}?subject=${encodeURIComponent("RepeatFree plans")}`;

/**
 * Plans & pricing: the GST note and the plan carousel.
 * Add credits is real (Razorpay); paid plans aren't on sale yet, so upgrading says so.
 */
export function PricingView({ paymentsReady, balanceCredits }: { paymentsReady: boolean; balanceCredits: number }) {
  const toast = useToast();
  const { credits } = useShell();
  const [recharge, setRecharge] = useState(false);

  function act(plan: PlanCard) {
    if (plan.id === "payg") return setRecharge(true);
    if (plan.id === "enterprise") return window.location.assign(SALES);
    toast(`${plan.name} isn't on sale yet. Contact sales to move to it.`, "info");
  }

  return (
    <>
      <PageHeader
        title="Plans & pricing"
        ask={false}
        actions={
          <>
            <ButtonLink href="/dashboard/usage" variant="outline" icon={<Wallet className="size-3.5" />}>
              {(credits ?? balanceCredits).toLocaleString("en-IN")} Credits
            </ButtonLink>
            <a href={SALES} className={buttonClass("outline")}>
              Contact sales
            </a>
            <AskButton />
          </>
        }
      />
      <div className="px-5 pb-16 pt-10 md:px-6">
        <motion.div variants={rise} initial="hidden" animate="show" custom={0} className="flex flex-wrap items-center gap-4 rounded-2xl border border-rf-line bg-rf-card px-4 py-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rf-warn-soft">
            <TriangleAlert className="size-4 text-rf-warn" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[0.875rem] font-medium text-rf-ink">Prices below exclude GST</p>
            <p className="mt-0.5 text-[0.8438rem] text-rf-ink-2">Complete your billing details so we can work out the tax. Nothing is charged until then.</p>
          </div>
          <ButtonLink href="/dashboard/business" size="lg">
            Complete billing details
          </ButtonLink>
        </motion.div>

        <div className="mt-6">
          <PlanCards plans={PLAN_CARDS} currentId="payg" onAction={act} />
        </div>

        <motion.div variants={rise} initial="hidden" animate="show" custom={3} className="mt-4 space-y-1 text-[0.7813rem] text-rf-muted">
          <p>₹1 = 1 credit. Rates are excl. GST*</p>
          <p>*Forward deployed engineering on &gt;10L minutes/month</p>
        </motion.div>
      </div>
      <RechargeDialog open={recharge} onClose={() => setRecharge(false)} paymentsReady={paymentsReady} />
    </>
  );
}
