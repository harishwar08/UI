"use client";

import { ArrowUpRight, BookOpen, FileText, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { PageBody, PageHeader } from "../shell/PageHeader";
import { Button, ButtonLink } from "../ui/Button";
import { timeAgo } from "../ui/time";
import { useToast } from "../ui/Toast";
import { Drawer } from "../deploy/kit/Drawer";
import { EmptyState } from "../deploy/kit/EmptyState";
import { RowMenu } from "../deploy/kit/Menu";
import { errorOf, send } from "../deploy/kit/send";
import { StatusPill } from "../deploy/kit/Table";
import { KnowledgeTable } from "./KnowledgeTable";
import { CreateKnowledgeDialog } from "./CreateKnowledgeDialog";
import { Dropzone } from "./Dropzone";
import { uploadFiles, type KnowledgeBase } from "./upload";

type Agent = { id: string; name: string };

/** Knowledge base: the first-run state, or the folders of files agents answer callers from. */
export function KnowledgeView({ bases: initial, agents, canManage, uploader }: { bases: KnowledgeBase[]; agents: Agent[]; canManage: boolean; uploader: string }) {
  const toast = useToast();
  const [bases, setBases] = useState(initial);
  const [creating, setCreating] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [adding, setAdding] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const open = bases.find((b) => b.key === openKey) ?? null;
  const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? "Agent";

  async function removeFile(kb: KnowledgeBase, fileId: string) {
    const answer = await send(`/api/rag/documents?id=${fileId}`, "DELETE");
    if (!answer.ok) return toast(errorOf(answer, "Couldn't delete the file."), "error");
    setBases((all) => all.map((b) => (b.key === kb.key ? { ...b, files: b.files.filter((f) => f.id !== fileId) } : b)).filter((b) => b.files.length > 0));
    toast("File deleted");
  }

  /** Deletes every file in the base; whatever fails to delete stays, and the base with it. */
  async function removeBase(kb: KnowledgeBase) {
    if (!window.confirm(`Delete “${kb.name}” and its ${kb.files.length} file${kb.files.length === 1 ? "" : "s"}?`)) return;
    const results = await Promise.all(kb.files.map(async (f) => ({ id: f.id, ok: (await send(`/api/rag/documents?id=${f.id}`, "DELETE")).ok })));
    const gone = new Set(results.filter((r) => r.ok).map((r) => r.id));
    setBases((all) => all.map((b) => (b.key === kb.key ? { ...b, files: b.files.filter((f) => !gone.has(f.id)) } : b)).filter((b) => b.files.length > 0));
    if (gone.size < kb.files.length) toast("Some files couldn't be deleted.", "error");
    else toast("Knowledge base deleted");
  }

  async function addFiles(kb: KnowledgeBase) {
    setBusy(true);
    const { done, error } = await uploadFiles(adding, kb.name, kb.agentId);
    setBusy(false);
    if (error) toast(error, "error");
    if (!done.length) return;
    setBases((all) => all.map((b) => (b.key === kb.key ? { ...b, files: [...done, ...b.files], updatedAt: new Date().toISOString() } : b)));
    setAdding([]);
    toast(`${done.length} file${done.length === 1 ? "" : "s"} added`);
  }

  const create = (size: "md" | "lg") =>
    canManage && agents.length > 0 ? (
      <Button size={size} icon={<Plus className="size-3.5" />} onClick={() => setCreating(true)}>
        Create knowledge base
      </Button>
    ) : null;

  return (
    <>
      <PageHeader title="Knowledge base" actions={bases.length ? create("md") : null} />
      {bases.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Create your first knowledge base"
          text="Upload files, so your agents have information to answer callers."
          actions={
            <>
              <ButtonLink href="/docs" target="_blank" rel="noopener noreferrer" variant="outline" size="lg" icon={<ArrowUpRight className="size-3.5" />}>
                Read docs
              </ButtonLink>
              {create("lg")}
            </>
          }
        />
      ) : (
        <PageBody>
          <KnowledgeTable bases={bases} uploader={uploader} canManage={canManage} onOpen={setOpenKey} onDelete={(kb) => void removeBase(kb)} />
        </PageBody>
      )}

      <CreateKnowledgeDialog open={creating} onClose={() => setCreating(false)} agents={agents} onCreated={(kb) => setBases((all) => [kb, ...all.filter((b) => b.key !== kb.key)])} />

      <Drawer open={Boolean(open)} onClose={() => (setOpenKey(null), setAdding([]))} title={open?.name ?? ""} subtitle={open ? `${open.files.length} file${open.files.length === 1 ? "" : "s"} · used by ${agentName(open.agentId)}` : undefined}>
        {open && (
          <div className="space-y-5">
            {canManage && (
              <div className="space-y-2">
                <Dropzone files={adding} onChange={setAdding} />
                {adding.length > 0 && (
                  <div className="flex justify-end">
                    <Button disabled={busy} onClick={() => void addFiles(open)}>
                      {busy ? "Uploading…" : `Upload ${adding.length} file${adding.length === 1 ? "" : "s"}`}
                    </Button>
                  </div>
                )}
              </div>
            )}
            <div>
              {open.files.map((f) => (
                <div key={f.id} className="group flex items-center gap-3 rounded-xl px-2.5 py-2.5 hover:bg-rf-tile">
                  <FileText className="size-4 text-rf-muted" />
                  <span className="min-w-0 flex-1 truncate text-[0.8125rem]">{f.name}</span>
                  {f.status === "indexed" ? <StatusPill tone="good">Ready</StatusPill> : f.status === "failed" ? <StatusPill tone="bad">Failed</StatusPill> : <StatusPill tone="warn">Processing</StatusPill>}
                  <span className="w-16 text-right text-[0.7188rem] text-rf-subtle">{timeAgo(f.createdAt)}</span>
                  {canManage && <RowMenu items={[{ label: "Delete file", icon: <Trash2 />, danger: true, onSelect: () => void removeFile(open, f.id) }]} />}
                </div>
              ))}
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}
