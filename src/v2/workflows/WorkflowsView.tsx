"use client";

import { GitBranch, Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";

import { PageBody, PageHeader } from "../shell/PageHeader";
import { Button, ButtonLink } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { timeAgo } from "../ui/time";
import { useToast } from "../ui/Toast";
import { EmptyState } from "../deploy/kit/EmptyState";
import { Field, TextArea, TextInput } from "../deploy/kit/Field";
import { TableHead, TableRow } from "../deploy/kit/Table";

type Flow = { id: string; name: string; description: string; createdAt: string };
const COLS = "minmax(0,1.2fr) minmax(0,2fr) 7.5rem";

/** Workflows: not shown in the reference, so the same first-run state and table as its siblings. */
export function WorkflowsView({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const [items, setItems] = useState<Flow[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  function create() {
    setItems((all) => [{ id: `${Date.now()}`, name: name.trim(), description: description.trim(), createdAt: new Date().toISOString() }, ...all]);
    setOpen(false);
    setName("");
    setDescription("");
    toast("Workflow created");
  }

  const createButton = (size: "md" | "lg") =>
    canManage ? (
      <Button size={size} icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>
        Create workflow
      </Button>
    ) : null;

  return (
    <>
      <PageHeader title="Workflows" actions={items.length ? createButton("md") : null} />
      {items.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title="Build your first workflow"
          text="Connect agents, tools and conditions into one call flow."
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
            <span>Workflow</span>
            <span>Description</span>
            <span>Last edited</span>
          </TableHead>
          <AnimatePresence initial={false}>
            {items.map((f, i) => (
              <TableRow key={f.id} cols={COLS} index={i}>
                <span className="truncate font-medium">{f.name}</span>
                <span className="truncate text-rf-muted">{f.description || "—"}</span>
                <span className="text-rf-muted">{timeAgo(f.createdAt)}</span>
              </TableRow>
            ))}
          </AnimatePresence>
        </PageBody>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Create workflow"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!name.trim()} onClick={create}>
              Create
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name" required>{(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter workflow name" />}</Field>
          <Field label="Description">{(id) => <TextArea id={id} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description" />}</Field>
        </div>
      </Dialog>
    </>
  );
}
