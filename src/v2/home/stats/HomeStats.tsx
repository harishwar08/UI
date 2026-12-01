"use client";

import { BarChart3, ScrollText } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Bone, Card } from "../../analytics/kit";
import { ButtonLink } from "../../ui/Button";
import { Funnel } from "./Funnel";
import { PaceChart } from "./PaceChart";
import { RateTable } from "./RateTable";
import { StatTiles } from "./StatTiles";
import {
  callsLastWeekSoFar,
  callsThisMonth,
  callsThisWeek,
  callsToday,
  callsYesterday,
  daysLeftInWeek,
  DEFAULT_WEEKLY_GOAL,
  monthPace,
  NO_CAMPAIGN,
  parseGoal,
  rateRows,
  tallyOf,
  type HomeCall,
} from "./stats";

const GOAL_KEY = "rf.home.weeklyGoal";
const LONG_DATE = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" });

function readGoal(): number {
  try {
    return parseGoal(window.localStorage.getItem(GOAL_KEY));
  } catch {
    return DEFAULT_WEEKLY_GOAL;
  }
}

function saveGoal(goal: number) {
  try {
    window.localStorage.setItem(GOAL_KEY, String(goal));
  } catch {
    // Storage can be blocked (private window); the goal still applies for this visit.
  }
}

const subscribeNothing = () => () => {};

/** False on the server and during hydration, true once running in the browser. */
function useInBrowser(): boolean {
  return useSyncExternalStore(subscribeNothing, () => true, () => false);
}

function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 5) return "Hello";
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Same shape as the real layout while the browser's clock is read, so days match the owner's time zone. */
function StatsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading stats">
      <Bone className="h-6 w-56" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="h-[9.5rem] space-y-4 p-5">
            <Bone className="h-3 w-24" />
            <Bone className="h-8 w-14" />
            <Bone className="h-3 w-32" />
          </Card>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="h-[22rem] p-5 xl:col-span-2">
          <Bone className="h-4 w-36" />
        </Card>
        <Card className="h-[22rem] p-5">
          <Bone className="h-4 w-28" />
        </Card>
      </div>
    </div>
  );
}

type Props = {
  ownerName: string;
  calls: HomeCall[];
  agents: Array<{ id: string; name: string }>;
  campaigns: string[];
};

/** Home: a greeting, four headline cards, the month's pace beside its funnel, and rates by agent and campaign. */
export function HomeStats({ ownerName, calls, agents, campaigns }: Props) {
  const inBrowser = useInBrowser();
  const [now] = useState(() => new Date());
  const [goalOverride, setGoalOverride] = useState<number | null>(null);

  if (!inBrowser) return <StatsSkeleton />;
  const goal = goalOverride ?? readGoal();

  const month = callsThisMonth(calls, now);
  const monthTally = tallyOf(month);
  const agentName = new Map(agents.map((a) => [a.id, a.name]));
  const byAgent = rateRows(
    month,
    (c) => (c.agentId && agentName.has(c.agentId) ? c.agentId : "Other"),
    agents.map((a) => ({ key: a.id, label: a.name })),
  );
  const byCampaign = rateRows(
    month,
    (c) => c.campaign ?? NO_CAMPAIGN,
    campaigns.map((name) => ({ key: name, label: name })),
  );

  return (
    <section aria-label="Call stats" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-2">
        <div>
          <h1 className="text-[1.5rem] font-medium tracking-[-0.02em]">
            {greeting(now)}, {ownerName}
          </h1>
          <p className="mt-1 text-[0.875rem] text-rf-muted">{LONG_DATE.format(now)} · here is how your agents are calling</p>
        </div>
        <div className="flex items-center gap-2">
          <ButtonLink href="/dashboard/analytics?tab=logs" variant="outline" icon={<ScrollText className="size-3.5" />}>
            Call logs
          </ButtonLink>
          <ButtonLink href="/dashboard/analytics" variant="primary" icon={<BarChart3 className="size-3.5" />}>
            Full analytics
          </ButtonLink>
        </div>
      </div>

      <StatTiles
        today={tallyOf(callsToday(calls, now))}
        yesterday={tallyOf(callsYesterday(calls, now))}
        week={tallyOf(callsThisWeek(calls, now))}
        lastWeekSoFar={tallyOf(callsLastWeekSoFar(calls, now))}
        month={monthTally}
        daysLeft={daysLeftInWeek(now)}
        goal={goal}
        onGoalChange={(g) => {
          setGoalOverride(g);
          saveGoal(g);
        }}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <PaceChart days={monthPace(calls, now)} />
        </div>
        <Funnel month={monthTally} />
      </div>

      <RateTable byAgent={byAgent} byCampaign={byCampaign} />
    </section>
  );
}
