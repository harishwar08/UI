"use client";

import Link from "next/link";
import { useId } from "react";

import type { CampaignAgent } from "@/lib/campaigns/agents";

const STATUS_LABEL: Record<CampaignAgent["status"], string> = { live: "Live", paused: "Paused", draft: "Draft", testing: "Testing" };

const choice = "flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition";
const choiceIdle = "border-border bg-surface text-ink hover:border-accent/60";
const choiceOn = "border-accent bg-accent-soft text-accent";

export function AgentPicker({
  agents,
  value,
  onChange,
  labelledBy,
}: {
  agents: CampaignAgent[];
  value: string;
  onChange: (id: string) => void;
  labelledBy: string;
}) {
  const ids = useId();
  const picked = agents.find((a) => a.id === value);

  if (!agents.length) {
    return (
      <p className="rounded-lg border border-warn/30 bg-warn/5 px-3 py-2 text-xs font-semibold text-warn">
        You need an agent to make the calls.{" "}
        <Link href="/dashboard/studio/agents" className="underline underline-offset-2">
          Create one in Agents Studio
        </Link>
        .
      </p>
    );
  }

  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-labelledby={labelledBy}>
        {agents.map((agent) => {
          const on = agent.id === value;
          return (
            <label key={agent.id} className={`${choice} cursor-pointer focus-within:border-accent ${on ? choiceOn : choiceIdle}`}>
              <input type="radio" name={`${ids}-agent`} value={agent.id} checked={on} onChange={() => onChange(agent.id)} className="sr-only" />
              <span className="min-w-0 truncate text-sm font-semibold">{agent.name}</span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  agent.status === "live" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-background text-muted"
                }`}
              >
                {STATUS_LABEL[agent.status]}
              </span>
            </label>
          );
        })}
      </div>
      {picked && picked.status !== "live" ? (
        <p className="mt-2 text-xs text-warn">
          {picked.name} isn&apos;t live. Make it live in{" "}
          <Link href={`/dashboard/studio/agents/${picked.id}`} className="font-semibold underline underline-offset-2">
            Agents Studio
          </Link>{" "}
          before you start calling.
        </p>
      ) : null}
    </div>
  );
}
