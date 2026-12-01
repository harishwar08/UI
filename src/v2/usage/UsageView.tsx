"use client";

import { ArrowDownToLine, CreditCard, Wallet } from "lucide-react";
import { motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { rise } from "../motion";
import { AskButton, PageHeader } from "../shell/PageHeader";
import { useShell } from "../shell/ShellContext";
import { Button, ButtonLink } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { downloadCsv } from "./csv";
import { rupees as formatRupees } from "./format";
import type { UsageData } from "./types";
import { UsageBreakdown, UsageEmpty } from "./UsageBreakdown";
import { UsageFilters, type Granularity } from "./UsageFilters";

function StatCard({ label, value, hint, loading }: { label: string; value: string; hint: string; loading: boolean }) {
  return (
    <div className="rounded-xl border border-rf-line bg-rf-card px-5 py-4">
      {loading ? (
        <>
          <span className="block h-4 w-20 animate-rf-shimmer rounded-full bg-rf-pill" />
          <span className="mt-3 block h-7 w-28 animate-rf-shimmer rounded-full bg-rf-pill" />
        </>
      ) : (
        <>
          <p className="text-[0.7813rem] text-rf-muted">{label}</p>
          <p className="mt-1 text-[1.5rem] font-medium tracking-[-0.015em] text-rf-ink">{value}</p>
          <p className="mt-0.5 text-[0.75rem] text-rf-muted">{hint}</p>
        </>
      )}
    </div>
  );
}

/** Usage: spend and balance for a date range, and what the spend went on. Real: lib/data/usage. */
export function UsageView({ data }: { data: UsageData }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { credits } = useShell();
  const [pending, startTransition] = useTransition();
  const [granularity, setGranularity] = useState<Granularity>("auto");

  const spend = data.breakdown.reduce((sum, row) => sum + row.spendPaise, 0);
  const empty = data.breakdown.length === 0;

  const go = (params: Record<string, string>) => startTransition(() => router.push(`${pathname}?${new URLSearchParams(params)}`, { scroll: false }));
  const refresh = () => startTransition(() => router.refresh());

  function download() {
    if (!data.days.some((d) => d.calls > 0)) return toast("Nothing to download in this period.", "info");
    downloadCsv(data.days, granularity, `repeatfree-usage-${data.range.from}-to-${data.range.to}.csv`);
  }

  return (
    <>
      <PageHeader
        title="Usage"
        ask={false}
        actions={
          <>
            <ButtonLink href="/dashboard/pricing" variant="outline" icon={<Wallet className="size-3.5" />}>
              {(credits ?? Math.floor(data.balancePaise / 100)).toLocaleString("en-IN")} Credits
            </ButtonLink>
            <Button onClick={download} disabled={pending} icon={<ArrowDownToLine className="size-3.5" />}>
              Download CSV
            </Button>
            <AskButton />
            <ButtonLink href="/dashboard/pricing" variant="brandSoft" icon={<CreditCard className="size-3.5" />}>
              Upgrade your plan
            </ButtonLink>
          </>
        }
      />
      <div className="px-5 pb-16 pt-5 md:px-6">
        <UsageFilters range={data.range} today={data.today} onPick={go} granularity={granularity} onGranularity={setGranularity} refreshing={pending} onRefresh={refresh} />

        {empty && !pending ? (
          <UsageEmpty onReset={() => go({ range: "30d" })} onRefresh={refresh} />
        ) : (
          <>
            <motion.div variants={rise} initial="hidden" animate="show" custom={0} className="mt-5 grid gap-5 md:grid-cols-2">
              <StatCard loading={pending} label="Total spend" value={formatRupees(spend)} hint="In the selected period" />
              <StatCard
                loading={pending}
                label="Credits remaining"
                value={formatRupees(data.balancePaise)}
                hint={`About ${data.minutesLeft.toLocaleString("en-IN")} min of talk`}
              />
            </motion.div>
            <motion.section variants={rise} initial="hidden" animate="show" custom={1} className="mt-6">
              <h2 className="text-[1rem] font-medium tracking-[-0.01em] text-rf-ink">Usage breakdown</h2>
              <UsageBreakdown rows={data.breakdown} total={spend} loading={pending} />
            </motion.section>
          </>
        )}
      </div>
    </>
  );
}
