"use client";

import { BookOpen, LayoutDashboard, Plus, Tag, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { Bone, Card, EmptyState, SelectMenu, useBriefLoading } from "../analytics/kit";
import { SearchPill } from "../home/Recents";
import { rise } from "../motion";
import { PageHeader } from "../shell/PageHeader";
import { Button, ButtonLink, IconButton } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { timeAgo } from "../ui/time";
import { useToast } from "../ui/Toast";

type Board = { id: string; name: string; tag: string; createdBy: string; editedAt: string };

const TAGS = ["Sales", "Support", "Campaigns", "Operations"];
const FIELD = "h-9 w-full rounded-full border border-rf-line bg-rf-card px-3 text-[0.8125rem] outline-none placeholder:text-rf-subtle focus:border-rf-line-strong";

function CreateBoardDialog({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (name: string, tag: string) => void }) {
  const [name, setName] = useState("");
  const [tag, setTag] = useState(TAGS[0]!);
  const submit = () => {
    onCreate(name.trim(), tag);
    setName("");
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create board"
      description="Name it and pick a tag. Widgets come next."
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>Cancel</Button>
          <Button size="lg" disabled={!name.trim()} onClick={submit}>Create board</Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[0.8125rem]">Name</span>
          <input className={FIELD} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && submit()} placeholder="Weekly sales calls" />
        </label>
        <div>
          <span className="mb-1.5 block text-[0.8125rem]">Tag</span>
          <SelectMenu label="Tag" align="left" value={tag} options={TAGS.map((t) => ({ value: t, label: t }))} onChange={setTag} className="w-full" />
        </div>
      </div>
    </Dialog>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 4 }, (_, i) => (
        <tr key={i} className="border-b border-rf-line last:border-0">
          <td className="px-4 py-3"><Bone className="h-[1.125rem] w-[12.5rem]" /></td>
          <td className="px-4 py-3"><Bone className="h-[1.125rem] w-[8rem]" /></td>
          <td className="px-4 py-3"><Bone className="h-[1.125rem] w-[10rem]" /></td>
          <td className="px-4 py-3"><Bone className="h-[1.125rem] w-[9rem]" /></td>
        </tr>
      ))}
    </>
  );
}

/** Boards: dashboards of the org's call data. A brief loading table, then the boards or the empty state. */
export function BoardsView({ owner }: { owner: string }) {
  const [boards, setBoards] = useState<Board[]>([]);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("all");
  const [open, setOpen] = useState(false);
  const loading = useBriefLoading("boards", 700);
  const toast = useToast();
  const shown = boards.filter((b) => (tag === "all" || b.tag === tag) && b.name.toLowerCase().includes(query.trim().toLowerCase()));

  const create = (name: string, boardTag: string) => {
    setBoards((all) => [{ id: `${Date.now()}`, name, tag: boardTag, createdBy: owner, editedAt: new Date().toISOString() }, ...all]);
    setOpen(false);
    toast("Board created");
  };

  const actions = (
    <>
      <ButtonLink href="/docs" variant="outline" icon={<BookOpen className="size-4" />}>Read docs</ButtonLink>
      <Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Create Board</Button>
    </>
  );

  return (
    <>
      <PageHeader title="Boards" actions={actions} />
      {!loading && boards.length === 0 ? (
        <EmptyState
          icon={LayoutDashboard}
          className="pt-[7.5rem]"
          title="Your data, at a glance"
          text="Create a board, add widgets, and monitor campaigns and agents in one place."
          actions={
            <>
              <ButtonLink href="/docs" variant="outline" size="lg" iconRight={<span aria-hidden>→</span>}>Read docs</ButtonLink>
              <Button size="lg" icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Create board</Button>
            </>
          }
        />
      ) : (
        <motion.div initial="hidden" animate="show" className="space-y-5 px-6 pb-16 pt-5">
          <motion.div variants={rise} custom={0}>
            <Card className="flex h-[12.5rem] flex-col justify-end px-6 pb-6">
              <h1 className="text-[1.375rem] font-medium tracking-[-0.01em]">Boards</h1>
              <p className="mt-1.5 text-[0.8125rem] text-rf-ink-2">Build and share dashboards from your org&apos;s engagement data.</p>
            </Card>
          </motion.div>
          <motion.div variants={rise} custom={1} className="flex items-center justify-between gap-3">
            <SearchPill value={query} onChange={setQuery} placeholder="Search boards by name" className="h-9 w-[12.5rem]" />
            <div className="flex items-center gap-2">
              <Tag className="size-4 text-rf-ink-2" />
              <SelectMenu label="Filter by tag" value={tag} options={[{ value: "all", label: "All tags" }, ...TAGS.map((t) => ({ value: t, label: t }))]} onChange={setTag} className="w-[8.125rem]" />
            </div>
          </motion.div>
          <motion.div variants={rise} custom={2}>
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-[0.8125rem]">
                <thead>
                  <tr className="border-b border-rf-line text-left text-rf-ink-2">
                    {["Name", "Tag", "Created by", "Last edited"].map((h) => <th key={h} className="px-4 py-4 font-normal">{h}</th>)}
                    <th className="w-12" />
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <SkeletonRows />
                  ) : (
                    shown.map((b) => (
                      <motion.tr key={b.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="group border-b border-rf-line last:border-0 hover:bg-rf-tile">
                        <td className="px-4 py-3.5 font-medium">{b.name}</td>
                        <td className="px-4 py-3.5"><span className="rounded-full bg-rf-brand-softer px-2.5 py-1 text-[0.75rem] text-rf-brand">{b.tag}</span></td>
                        <td className="px-4 py-3.5 text-rf-ink-2">{b.createdBy}</td>
                        <td className="px-4 py-3.5 text-rf-ink-2">{timeAgo(b.editedAt)}</td>
                        <td className="px-2">
                          <IconButton label={`Delete ${b.name}`} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setBoards((all) => all.filter((x) => x.id !== b.id))}>
                            <Trash2 className="size-4" />
                          </IconButton>
                        </td>
                      </motion.tr>
                    ))
                  )}
                  {!loading && shown.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-10 text-center text-rf-muted">No boards match</td></tr>
                  )}
                </tbody>
              </table>
            </Card>
          </motion.div>
        </motion.div>
      )}
      <CreateBoardDialog open={open} onClose={() => setOpen(false)} onCreate={create} />
    </>
  );
}
