"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../motion";
import { PageHeader } from "../shell/PageHeader";
import { LineTabs, PillTabs } from "../ui/PillTabs";
import { CallLogs } from "./CallLogs";
import { FilterBar } from "./FilterBar";
import { applyFilters, type FilterState } from "./filters";
import { inRange, lastDays, type DateRange } from "./metrics";
import { Overview } from "./Overview";
import { Connectivity, Engagement, Tools } from "./TabPanels";
import { Experiments, Goals, GroupByPanel } from "./TabPanels2";
import type { AnalyticsData } from "./types";

export type AnalyticsTab = "overview" | "connectivity" | "engagement" | "tools" | "goals" | "experiments" | "groupby" | "logs";

const BETA = <span className="rounded-md bg-rf-pill px-1.5 py-px text-[0.6563rem] font-medium text-rf-ink-2">Beta</span>;

const TABS: Array<{ value: AnalyticsTab; label: string; badge?: typeof BETA }> = [
  { value: "overview", label: "Overview" },
  { value: "connectivity", label: "Connectivity" },
  { value: "engagement", label: "Engagement" },
  { value: "tools", label: "Tools" },
  { value: "goals", label: "Goals" },
  { value: "experiments", label: "Experiments", badge: BETA },
  { value: "groupby", label: "Group by" },
  { value: "logs", label: "Call Logs" },
];

const BASE = "/dashboard/analytics";

function pathFor(tab: AnalyticsTab): string {
  if (tab === "logs") return `${BASE}/call-logs`;
  return tab === "overview" ? BASE : `${BASE}?tab=${tab}`;
}

/**
 * Agent analytics: "Agent Analytics / workspace / agent" on top, then campaigns, dates and filters,
 * then the tabs. Call logs is the last tab and has its own address, which the sidebar links to.
 */
export function AnalyticsView({ data, initialTab }: { data: AnalyticsData; initialTab: AnalyticsTab }) {
  const [tab, setTab] = useState<AnalyticsTab>(initialTab);
  const [range, setRange] = useState<DateRange>(() => lastDays(7));
  const [filters, setFilters] = useState<FilterState>({ campaigns: [], fields: [] });
  const [percent, setPercent] = useState<"count" | "percent">("count");
  const calls = applyFilters(inRange(data.calls, range), filters);
  const loadKey = `${range.from.getTime()}-${range.to.getTime()}-${JSON.stringify(filters)}`;
  const agentName = data.agents[0]?.name ?? "All agents";

  const pick = (next: AnalyticsTab) => {
    setTab(next);
    window.history.pushState(null, "", pathFor(next));
  };

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Agent Analytics" },
          { label: data.businessName, menu: true },
          { label: data.agents.length > 1 ? "All agents" : agentName, menu: true },
        ]}
      />
      <div className="px-6 pb-16 pt-5">
        <FilterBar campaigns={data.campaigns} filters={filters} onFilters={setFilters} range={range} onRange={setRange} showCampaigns={tab !== "experiments"} />
        <div className="mt-5 flex items-end gap-4">
          <div className="rf-scroll min-w-0 flex-1 overflow-x-auto">
            <LineTabs value={tab} onChange={pick} tabs={TABS} className="min-w-max gap-0 [&>button]:px-2.5 [&>button]:text-[0.8438rem]" />
          </div>
          {tab === "overview" && (
            <PillTabs
              framed
              className="mb-2"
              value={percent}
              onChange={setPercent}
              tabs={[{ value: "count", label: "#" }, { value: "percent", label: "%" }]}
            />
          )}
        </div>
        <div className="mt-5">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.fast}>
              {tab === "overview" && <Overview calls={calls} range={range} percent={percent === "percent"} loadKey={loadKey} />}
              {tab === "connectivity" && <Connectivity calls={calls} range={range} />}
              {tab === "engagement" && <Engagement calls={calls} />}
              {tab === "tools" && <Tools />}
              {tab === "goals" && <Goals calls={calls} />}
              {tab === "experiments" && <Experiments />}
              {tab === "groupby" && <GroupByPanel calls={calls} />}
              {tab === "logs" && <CallLogs calls={calls} loadKey={loadKey} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </>
  );
}
