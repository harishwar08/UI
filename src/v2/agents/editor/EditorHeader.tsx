"use client";

import { ChevronDown, ChevronLeft, Loader2, MoreHorizontal, Phone, Rocket, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AgentAvatar } from "../../ui/Avatar";
import { Button, IconButton } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { useToast } from "../../ui/Toast";
import { MenuDivider, MenuItem, Popover } from "../ui/Popover";
import type { AgentDraft } from "./useAgentDraft";

type Props = {
  draft: AgentDraft;
  askOpen: boolean;
  testOpen: boolean;
  onAsk: () => void;
  onTest: () => void;
};

/** The agent's name, renamed in place: click it, type, Enter or click away saves. */
function AgentName({ draft }: { draft: AgentDraft }) {
  const [editing, setEditing] = useState(false);
  const name = draft.config.identity.name;
  const [value, setValue] = useState(name);

  const commit = () => {
    setEditing(false);
    const next = value.trim();
    if (next && next !== name) draft.update((c) => ({ ...c, identity: { ...c.identity, name: next } }));
    else setValue(name);
  };

  if (editing) {
    return (
      <input
        autoFocus
        aria-label="Agent name"
        value={value}
        maxLength={60}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setValue(name);
            setEditing(false);
          }
        }}
        className="h-7 w-[13.75rem] rounded-lg border border-rf-line-strong bg-rf-card px-2 text-[0.9375rem] outline-none"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        setValue(name);
        setEditing(true);
      }}
      className="truncate rounded-lg px-1 text-[0.9375rem] text-rf-ink-2 transition-colors hover:bg-rf-pill hover:text-rf-ink"
      title="Rename"
    >
      {name}
    </button>
  );
}

function VersionMenu({ draft }: { draft: AgentDraft }) {
  const [open, setOpen] = useState(false);
  const { view } = draft;
  const unpublished = view.revision !== view.publishedRevision || view.publishedRevision === 0;
  const version = view.liveVersion ?? 1;
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      className="w-[15rem]"
      trigger={
        <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[0.9375rem] text-rf-ink hover:bg-rf-pill">
          v{version} · {unpublished ? "Draft" : "Live"}
          <ChevronDown className={`size-4 text-rf-muted transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      }
    >
      <p className="px-2.5 pb-1 pt-1.5 text-[0.7188rem] text-rf-muted">Versions</p>
      <MenuItem checked={unpublished} onClick={() => setOpen(false)} hint={`rev ${view.revision}`}>
        Draft
      </MenuItem>
      {view.liveVersion !== null && (
        <MenuItem checked={!unpublished} onClick={() => setOpen(false)} hint={view.publishedAt ? new Date(view.publishedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : undefined}>
          v{view.liveVersion} · Live
        </MenuItem>
      )}
      <MenuDivider />
      <MenuItem
        icon={<Rocket />}
        onClick={() => {
          setOpen(false);
          void draft.publish();
        }}
      >
        Publish draft
      </MenuItem>
    </Popover>
  );
}

function MoreMenu({ draft }: { draft: AgentDraft }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const toast = useToast();
  const router = useRouter();
  const id = draft.view.employeeId;

  const remove = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/studio/agents/${id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        toast(data?.error ?? "Could not delete the agent.", "error");
        return;
      }
      toast("Agent deleted");
      router.push("/dashboard/agents");
    } catch {
      toast("Could not reach the server.", "error");
    } finally {
      setDeleting(false);
      setConfirm(false);
    }
  };

  return (
    <>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        align="right"
        className="w-[11.25rem]"
        trigger={
          <IconButton label="More" onClick={() => setOpen((o) => !o)} className="size-9 border border-rf-line bg-rf-card">
            <MoreHorizontal className="size-4" />
          </IconButton>
        }
      >
        <MenuItem icon={<Rocket />} onClick={() => (setOpen(false), void draft.publish())}>
          Publish
        </MenuItem>
        <MenuDivider />
        <MenuItem icon={<Trash2 />} danger onClick={() => (setOpen(false), setConfirm(true))}>
          Delete agent
        </MenuItem>
      </Popover>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this agent?"
        description={`${draft.config.identity.name} stops taking calls and its settings are removed. This can't be undone.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={remove} disabled={deleting} icon={deleting ? <Loader2 className="size-3.5 animate-spin" /> : undefined}>
              Delete agent
            </Button>
          </>
        }
      />
    </>
  );
}

/** The editor's top bar: back, the agent and its version, then Improve with AI, Test agent and more. */
export function EditorHeader({ draft, askOpen, testOpen, onAsk, onTest }: Props) {
  return (
    <header className="flex h-[3.75rem] shrink-0 items-center gap-2 px-4">
      <Link href="/dashboard/agents" aria-label="Back to agents" className="inline-flex size-7 items-center justify-center rounded-full text-rf-ink-2 hover:bg-rf-pill">
        <ChevronLeft className="size-[1.125rem]" />
      </Link>
      <AgentAvatar seed={draft.view.employeeId} name={draft.config.identity.name} size="sm" />
      <AgentName draft={draft} />
      <span className="text-rf-subtle">/</span>
      <VersionMenu draft={draft} />
      {draft.saveState === "saving" && <Loader2 className="size-3.5 animate-spin text-rf-subtle" aria-label="Saving" />}
      <div className="flex-1" />
      {!askOpen && (
        <Button size="lg" variant="secondary" onClick={onAsk} icon={<Sparkles className="size-4 text-rf-brand" />}>
          Improve with AI
        </Button>
      )}
      {!testOpen && (
        <Button size="lg" onClick={onTest} icon={<Phone className="size-4" />}>
          Test agent
        </Button>
      )}
      {draft.publishing && <Loader2 className="size-4 animate-spin text-rf-muted" aria-label="Publishing" />}
      <MoreMenu draft={draft} />
    </header>
  );
}
