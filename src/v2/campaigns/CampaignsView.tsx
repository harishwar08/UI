"use client";

import { ArrowRight, Megaphone, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageBody, PageHeader } from "../shell/PageHeader";
import { Button, ButtonLink } from "../ui/Button";
import { timeAgo } from "../ui/time";
import { EmptyState } from "../deploy/kit/EmptyState";
import { TableHead, TableRow } from "../deploy/kit/Table";
import type { AgentChoice, NumberChoice } from "../deploy/kit/types";
import { CampaignStatus } from "./CampaignStatus";
import { ScheduleCampaignDialog } from "./ScheduleCampaignDialog";

export type CampaignRow = { id: string; name: string; status: "draft" | "running" | "paused" | "completed"; total: number; done: number; pickedUp: number; createdAt: string; agentName: string };

const COLS = "minmax(0,1.6fr) minmax(0,1fr) 7.5rem minmax(0,1fr) 6.875rem";

/** Outbound campaigns: the first-run state, or every campaign with its progress. */
export function CampaignsView({ campaigns, agents, numbers, canManage }: { campaigns: CampaignRow[]; agents: AgentChoice[]; numbers: NumberChoice[]; canManage: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const create = (size: "md" | "lg") =>
    canManage ? (
      <Button size={size} icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>
        Create campaign
      </Button>
    ) : null;

  return (
    <>
      <PageHeader title="Outbound campaigns" actions={campaigns.length ? create("md") : null} />
      {campaigns.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Reach thousands of customers by phone"
          text="Upload a contact list, pick an agent, and launch automated outbound calls."
          actions={
            <>
              <ButtonLink href="/dashboard/deploy" variant="outline" size="lg" iconRight={<ArrowRight className="size-3.5" />}>
                Build with API
              </ButtonLink>
              {create("lg")}
            </>
          }
        />
      ) : (
        <PageBody>
          <TableHead cols={COLS}>
            <span>Campaign</span>
            <span>Agent</span>
            <span>Status</span>
            <span>Progress</span>
            <span>Created</span>
          </TableHead>
          {campaigns.map((c, i) => {
            const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
            return (
              <TableRow key={c.id} cols={COLS} index={i} onClick={() => router.push(`/dashboard/campaigns/${c.id}`)}>
                <span className="truncate font-medium">{c.name}</span>
                <span className="truncate text-rf-ink-2">{c.agentName}</span>
                <CampaignStatus status={c.status} />
                <span className="flex items-center gap-2.5">
                  <span className="h-1.5 w-20 overflow-hidden rounded-full bg-rf-pill">
                    <span className="block h-full rounded-full bg-rf-brand transition-[width] duration-500" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="tabular-nums text-rf-muted">
                    {c.done}/{c.total}
                  </span>
                </span>
                <span className="text-rf-muted">{timeAgo(c.createdAt)}</span>
              </TableRow>
            );
          })}
        </PageBody>
      )}
      <ScheduleCampaignDialog open={open} onClose={() => setOpen(false)} agents={agents} numbers={numbers} />
    </>
  );
}
