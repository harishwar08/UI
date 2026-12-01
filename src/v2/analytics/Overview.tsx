"use client";

import { motion } from "motion/react";
import { useId, useState } from "react";

import { rise, spring } from "../motion";
import { cn } from "../ui/cn";
import { Tooltip } from "../ui/Tooltip";
import { Bone, Card, SelectMenu, useBriefLoading } from "./kit";
import { LineChart } from "./LineChart";
import { kpis, series, type DateRange, type Granularity, type MetricKey } from "./metrics";
import { BreakdownCard, GroupTables } from "./OverviewParts";
import { clock, type CallRow } from "./types";

type Tile = { key: MetricKey; label: string; hint: string; value: string; format: (v: number) => string };

const GRANULARITY: Array<{ value: Granularity; label: string }> = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
];

const pct = (v: number) => `${v.toFixed(2)}%`;
const int = (v: number) => String(Math.round(v));

function tilesFor(calls: CallRow[], percent: boolean): Tile[] {
  const k = kpis(calls);
  return [
    { key: "attempted", label: "Calls attempted", hint: "Every call placed or received in the range", value: String(k.attempted), format: int },
    percent
      ? { key: "connected", label: "Picked-up rate", hint: "Share of attempts that were answered", value: pct(k.pickupRate * 100), format: pct }
      : { key: "connected", label: "Connected calls", hint: "Calls that were answered", value: String(k.connected), format: int },
    { key: "latency", label: "Latency", hint: "Average time the agent took to reply", value: `${k.latencyMs} ms`, format: (v) => `${Math.round(v)} ms` },
    { key: "duration", label: "Avg call duration", hint: "Average length of answered calls", value: clock(k.avgDuration), format: clock },
    { key: "minutes", label: "Total minutes", hint: "Talk time across answered calls", value: String(k.totalMinutes), format: int },
    percent
      ? { key: "short", label: "Short calls", hint: "Share of answered calls under 20 seconds", value: pct(k.shortRate * 100), format: pct }
      : { key: "short", label: "Short calls", hint: "Answered calls under 20 seconds", value: String(k.short), format: int },
  ];
}

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="space-y-3 px-4 py-4">
          <Bone className="h-3.5 w-24" />
          <Bone className="h-6 w-28" />
        </div>
      ))}
    </div>
  );
}

/** Overview: six KPI tiles over a chart of the picked one, then outcomes, failures, agents and campaigns. */
export function Overview({ calls, range, percent, loadKey }: { calls: CallRow[]; range: DateRange; percent: boolean; loadKey: string }) {
  const [metric, setMetric] = useState<MetricKey>("attempted");
  const [gran, setGran] = useState<Granularity>("day");
  const pillId = useId();
  const loading = useBriefLoading(loadKey);
  const tiles = tilesFor(calls, percent);
  const active = tiles.find((t) => t.key === metric) ?? tiles[0]!;
  const points = series(calls, range, gran, metric, percent);

  return (
    <motion.div initial="hidden" animate="show" className="space-y-5">
      <motion.div variants={rise} custom={0}>
        <Card className="p-3">
          {loading ? (
            <KpiSkeleton />
          ) : (
            <div role="tablist" aria-label="Metrics" className="grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-6">
              {tiles.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={t.key === metric}
                  onClick={() => setMetric(t.key)}
                  className="group relative rounded-xl px-4 py-4 text-left"
                >
                  {t.key === metric && <motion.span layoutId={pillId} transition={spring.pill} className="absolute inset-0 rounded-xl bg-rf-tile shadow-[inset_0_0_0_1px_var(--color-rf-line)]" />}
                  <span className="relative block">
                    <Tooltip label={t.hint} side="bottom">
                      <span className={cn("text-[0.8125rem] text-rf-ink-2 decoration-rf-subtle decoration-dotted underline-offset-4", t.key === metric && "underline")}>{t.label}</span>
                    </Tooltip>
                    <motion.span key={t.value} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 block text-[1.3125rem] tabular-nums tracking-[-0.01em] text-rf-ink">
                      {t.value}
                    </motion.span>
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end px-1 pt-3">
            <SelectMenu label="Group the chart by" value={gran} options={GRANULARITY} onChange={setGran} className="w-[6.25rem]" />
          </div>
          <div className="px-1 pb-2 pt-4">{loading ? <div className="h-[17.25rem]" /> : <LineChart points={points} format={active.format} metricLabel={active.label} />}</div>
        </Card>
      </motion.div>
      <motion.div variants={rise} custom={1} className="grid gap-5 lg:grid-cols-2">
        <BreakdownCard kind="outcomes" calls={calls} />
        <BreakdownCard kind="failures" calls={calls} />
      </motion.div>
      <motion.div variants={rise} custom={2}>
        <GroupTables calls={calls} />
      </motion.div>
    </motion.div>
  );
}
