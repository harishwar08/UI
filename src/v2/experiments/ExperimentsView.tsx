"use client";

import { FlaskConical, Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";

import { PageBody, PageHeader } from "../shell/PageHeader";
import { Button, ButtonLink } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { timeAgo } from "../ui/time";
import { useToast } from "../ui/Toast";
import { EmptyState } from "../deploy/kit/EmptyState";
import { Field, TextInput } from "../deploy/kit/Field";
import { Select } from "../deploy/kit/Select";
import { StatusPill, TableHead, TableRow } from "../deploy/kit/Table";
import type { AgentChoice } from "../deploy/kit/types";

type Experiment = { id: string; name: string; agent: string; a: string; b: string; split: number; createdAt: string };

const COLS = "minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) 5.625rem 6.25rem 5.625rem";
const SPLITS = [10, 25, 50].map((n) => ({ value: String(n), label: `${n}% to B` }));

/** Experiments (Beta): the first-run state, and experiments set up in this session. */
export function ExperimentsView({ agents, canManage }: { agents: AgentChoice[]; canManage: boolean }) {
  const toast = useToast();
  const [items, setItems] = useState<Experiment[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", agentId: null as string | null, a: null as string | null, b: null as string | null, split: "50" });
  const agent = agents.find((x) => x.id === form.agentId);
  const versions = (agent?.versions ?? []).map((v) => ({ value: v.value, label: v.label }));
  const ready = form.name.trim() && agent && form.a && form.b && form.a !== form.b;

  function create() {
    if (!ready || !agent) return;
    const label = (v: string | null) => agent.versions.find((x) => x.value === v)?.label ?? "";
    setItems((all) => [{ id: `${Date.now()}`, name: form.name.trim(), agent: agent.name, a: label(form.a), b: label(form.b), split: Number(form.split), createdAt: new Date().toISOString() }, ...all]);
    setOpen(false);
    setForm({ name: "", agentId: null, a: null, b: null, split: "50" });
    toast("Experiment created");
  }

  const createButton = (size: "md" | "lg") =>
    canManage ? (
      <Button size={size} icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>
        Create experiment
      </Button>
    ) : null;

  return (
    <>
      <PageHeader title="Experiments" actions={items.length ? createButton("md") : null} />
      {items.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="Run your first experiment"
          text="Compare agent versions on live traffic and let the numbers pick the winner."
          actions={
            <>
              <ButtonLink href="/docs" target="_blank" rel="noopener noreferrer" variant="outline" size="lg">
                Read docs
              </ButtonLink>
              {createButton("lg")}
            </>
          }
        />
      ) : (
        <PageBody>
          <TableHead cols={COLS}>
            <span>Name</span>
            <span>Agent</span>
            <span>Versions</span>
            <span>Split</span>
            <span>Status</span>
            <span>Created</span>
          </TableHead>
          <AnimatePresence initial={false}>
            {items.map((x, i) => (
              <TableRow key={x.id} cols={COLS} index={i}>
                <span className="truncate font-medium">{x.name}</span>
                <span className="truncate text-rf-ink-2">{x.agent}</span>
                <span className="truncate text-rf-ink-2">
                  {x.a} vs {x.b}
                </span>
                <span className="tabular-nums text-rf-ink-2">
                  {100 - x.split}/{x.split}
                </span>
                <span>
                  <StatusPill tone="muted">Draft</StatusPill>
                </span>
                <span className="text-rf-muted">{timeAgo(x.createdAt)}</span>
              </TableRow>
            ))}
          </AnimatePresence>
        </PageBody>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Create experiment"
        width="max-w-[32.5rem]"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!ready} onClick={create}>
              Create
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name" required>{(id) => <TextInput id={id} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Enter experiment name" />}</Field>
          <Field label="Agent" required>
            {(id) => <Select id={id} value={form.agentId} placeholder="Select an agent" options={agents.map((a) => ({ value: a.id, label: a.name }))} onChange={(agentId) => setForm((f) => ({ ...f, agentId, a: null, b: null }))} />}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Version A" required>{(id) => <Select id={id} searchable={false} disabled={!agent} value={form.a} placeholder="Version" options={versions} onChange={(a) => setForm((f) => ({ ...f, a }))} />}</Field>
            <Field label="Version B" required error={form.a && form.a === form.b ? "Pick a different version" : null}>
              {(id) => <Select id={id} searchable={false} disabled={!agent} value={form.b} placeholder="Version" options={versions} onChange={(b) => setForm((f) => ({ ...f, b }))} />}
            </Field>
          </div>
          <Field label="Traffic">{(id) => <Select id={id} searchable={false} value={form.split} options={SPLITS} onChange={(split) => setForm((f) => ({ ...f, split }))} />}</Field>
        </div>
      </Dialog>
    </>
  );
}
