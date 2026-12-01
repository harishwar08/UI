"use client";

import { ArrowRight, BookOpen, PhoneIncoming, Plus, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useMemo, useState } from "react";

import { PageBody, PageHeader } from "../shell/PageHeader";
import { AgentAvatar } from "../ui/Avatar";
import { Button, ButtonLink } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { formatPhone } from "@/lib/format";
import { EmptyState } from "../deploy/kit/EmptyState";
import { Toggle } from "../deploy/kit/Field";
import { RowMenu } from "../deploy/kit/Menu";
import { errorOf, send } from "../deploy/kit/send";
import { StatusPill, TableHead, TableRow } from "../deploy/kit/Table";
import type { DeployData, NumberChoice } from "../deploy/kit/types";
import { CreateInboundDialog } from "./CreateInboundDialog";

const COLS = "minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.3fr) 6.875rem 3rem 2.25rem";

type Deployment = { agentId: string; name: string; numbers: NumberChoice[] };

/**
 * Inbound calls: every agent that answers a number, with its numbers and an on/off switch.
 * A deployment is the agent on its numbers; turning it off stops it picking up on them.
 */
export function InboundView({ agents, numbers: initial, canManage }: DeployData) {
  const toast = useToast();
  const [numbers, setNumbers] = useState(initial);
  const [names, setNames] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);

  const deployments = useMemo<Deployment[]>(() => {
    const byAgent = new Map<string, NumberChoice[]>();
    for (const n of numbers) if (n.agentId) byAgent.set(n.agentId, [...(byAgent.get(n.agentId) ?? []), n]);
    return [...byAgent.entries()].map(([agentId, list]) => {
      const agentName = agents.find((a) => a.id === agentId)?.name ?? "Agent";
      return { agentId, name: names[agentId] ?? `${agentName} inbound`, numbers: list };
    });
  }, [numbers, agents, names]);
  const shown = deployments;

  async function update(list: NumberChoice[], fields: { incomingOn?: boolean; agentId?: null }) {
    for (const n of list) {
      const answer = await send(`/api/phone-numbers/${n.id}`, "PATCH", fields);
      if (!answer.ok) return toast(errorOf(answer, "Couldn't update the number."), "error");
    }
    const ids = new Set(list.map((n) => n.id));
    setNumbers((all) => all.map((n) => (ids.has(n.id) ? { ...n, ...(fields.incomingOn === undefined ? {} : { incomingOn: fields.incomingOn }), ...(fields.agentId === null ? { agentId: null } : {}) } : n)));
    toast(fields.agentId === null ? "Inbound deployment removed" : fields.incomingOn ? "Answering calls again" : "Paused: calls are no longer answered");
  }

  const create = canManage ? (
    <Button icon={<Plus className="size-3.5" />} onClick={() => setCreating(true)}>
      Create inbound
    </Button>
  ) : null;

  return (
    <>
      <PageHeader
        title="Inbound calls"
        actions={
          <>
            <ButtonLink href="/dashboard/deploy" variant="secondary" icon={<BookOpen className="size-3.5" />}>
              Read docs
            </ButtonLink>
            {create}
          </>
        }
      />
      {deployments.length === 0 ? (
        <EmptyState
          icon={PhoneIncoming}
          title="Answer inbound calls automatically"
          text="Connect a phone number, assign an agent, and answer calls around the clock."
          actions={
            <>
              <ButtonLink href="/dashboard/deploy" variant="outline" size="lg" iconRight={<ArrowRight className="size-3.5" />}>
                Build with API
              </ButtonLink>
              {canManage && (
                <Button size="lg" icon={<Plus className="size-3.5" />} onClick={() => setCreating(true)}>
                  Create inbound
                </Button>
              )}
            </>
          }
        />
      ) : (
        <PageBody>
          <div>
            <TableHead cols={COLS}>
              <span>Name</span>
              <span>Agent</span>
              <span>Phone numbers</span>
              <span>Status</span>
              <span />
              <span />
            </TableHead>
            <AnimatePresence initial={false}>
              {shown.map((d, i) => {
                const agentName = agents.find((a) => a.id === d.agentId)?.name ?? "Agent";
                const live = d.numbers.some((n) => n.incomingOn);
                return (
                  <TableRow key={d.agentId} cols={COLS} index={i}>
                    <span className="truncate font-medium">{d.name}</span>
                    <span className="flex min-w-0 items-center gap-2">
                      <AgentAvatar seed={d.agentId} name={agentName} size="sm" />
                      <span className="truncate">{agentName}</span>
                    </span>
                    <span className="truncate text-rf-ink-2">{d.numbers.map((n) => formatPhone(n.number)).join(", ")}</span>
                    <span>{live ? <StatusPill tone="good" pulse>Live</StatusPill> : <StatusPill tone="muted">Paused</StatusPill>}</span>
                    <Toggle on={live} disabled={!canManage} label={live ? "Pause" : "Resume"} onChange={(on) => void update(d.numbers, { incomingOn: on })} />
                    {canManage ? (
                      <RowMenu
                        items={[
                          { label: "Open agent", onSelect: () => window.location.assign(`/dashboard/agents/${d.agentId}`) },
                          { label: "Remove", icon: <Trash2 />, danger: true, onSelect: () => void update(d.numbers, { agentId: null }) },
                        ]}
                      />
                    ) : (
                      <span />
                    )}
                  </TableRow>
                );
              })}
            </AnimatePresence>
          </div>
        </PageBody>
      )}
      <CreateInboundDialog
        open={creating}
        onClose={() => setCreating(false)}
        agents={agents}
        numbers={numbers}
        onDeployed={(d) => {
          const ids = new Set(d.numberIds);
          setNumbers((all) => all.map((n) => (ids.has(n.id) ? { ...n, agentId: d.agentId, incomingOn: true } : n)));
          setNames((all) => ({ ...all, [d.agentId]: d.name }));
        }}
      />
    </>
  );
}
