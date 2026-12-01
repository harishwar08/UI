"use client";

import { CreditCard } from "lucide-react";
import { motion } from "motion/react";
import type { ComponentProps } from "react";

import { rise } from "../motion";
import { PageHeader } from "../shell/PageHeader";
import { ButtonLink } from "../ui/Button";
import { HomeStats } from "./stats/HomeStats";

/** Home: the call stats dashboard. Wider than other pages so the cards and chart have room on desktop. */
export function HomeView({ stats }: { stats: ComponentProps<typeof HomeStats> }) {
  return (
    <>
      <PageHeader
        title="Home"
        actions={
          <ButtonLink href="/dashboard/pricing" variant="brandSoft" icon={<CreditCard className="size-3.5" />}>
            Upgrade your plan
          </ButtonLink>
        }
      />
      <div className="w-full px-[clamp(1.25rem,3.5vw,3.5rem)]">
        <motion.div variants={rise} initial="hidden" animate="show" className="mx-auto w-full max-w-[86rem] pb-16 pt-6">
          <HomeStats {...stats} />
        </motion.div>
      </div>
    </>
  );
}
