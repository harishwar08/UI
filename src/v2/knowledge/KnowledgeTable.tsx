"use client";

import { ChevronUp, FolderOpen, Library, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";

import { ease } from "../motion";
import { SearchPill } from "../home/Recents";
import { cn } from "../ui/cn";
import { timeAgo } from "../ui/time";
import { RowMenu } from "../deploy/kit/Menu";
import type { KnowledgeBase } from "./upload";

type SortKey = "name" | "by";
type Sort = { key: SortKey; dir: 1 | -1 };

// Name gets the room; the menu column is just wide enough for its button.
const COLS = "grid grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,0.75fr)_2.5rem] items-center gap-4";

/** "Now" for the first minute, as the reference's Uploaded at column; "5m ago" after. */
function uploadedAt(iso: string): string {
  return Date.now() - Date.parse(iso) < 60_000 ? "Now" : timeAgo(iso);
}

/** A sortable column title; its chevron is dark when it sorts the table, faint otherwise. */
function SortHead({ label, active, dir, onClick }: { label: string; active: boolean; dir: 1 | -1; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex items-center gap-1.5 text-left hover:text-rf-ink">
      {label}
      <ChevronUp
        className={cn(
          "size-3.5 transition-[transform,opacity] duration-150",
          active ? "opacity-70" : "opacity-25 group-hover:opacity-50",
          active && dir === -1 && "rotate-180",
        )}
      />
    </button>
  );
}

/**
 * The knowledge bases as the reference lists them: a search pill, then one bordered card with
 * sortable Name and Uploaded by columns, Uploaded at, and a row menu.
 */
export function KnowledgeTable({
  bases,
  uploader,
  canManage,
  onOpen,
  onDelete,
}: {
  bases: KnowledgeBase[];
  uploader: string;
  canManage: boolean;
  onOpen: (key: string) => void;
  onDelete: (kb: KnowledgeBase) => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>({ key: "name", dir: 1 });

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hits = q ? bases.filter((b) => b.name.includes(q) || b.description.toLowerCase().includes(q)) : bases;
    // Everything here was uploaded by the same account, so "Uploaded by" sorts by name within it.
    return [...hits].sort((a, b) => sort.dir * a.name.localeCompare(b.name));
  }, [bases, query, sort]);

  const toggle = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  return (
    <div>
      <SearchPill value={query} onChange={setQuery} placeholder="Search knowledge bases" className="h-9 w-[15.625rem]" />
      <div className="mt-6 overflow-hidden rounded-2xl border border-rf-line bg-rf-card">
        <div className={cn(COLS, "border-b border-rf-line px-5 py-4 text-[0.8125rem] text-rf-ink-2")}>
          <SortHead label="Name" active={sort.key === "name"} dir={sort.dir} onClick={() => toggle("name")} />
          <SortHead label="Uploaded by" active={sort.key === "by"} dir={sort.dir} onClick={() => toggle("by")} />
          <span>Uploaded at</span>
          <span />
        </div>
        <AnimatePresence initial={false}>
          {shown.map((kb) => (
            <motion.div
              key={kb.key}
              layout="position"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={ease.fast}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(kb.key)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(kb.key))}
              className={cn(COLS, "cursor-pointer border-b border-rf-line px-5 py-3.5 transition-colors duration-150 last:border-b-0 hover:bg-rf-tile focus-visible:bg-rf-tile focus-visible:outline-none")}
            >
              <span className="flex min-w-0 items-center gap-3.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-rf-brand-soft text-rf-ink">
                  <Library className="size-4" strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.875rem]">{kb.name}</span>
                  <span className="mt-0.5 block truncate text-[0.8125rem] text-rf-ink-2">{kb.description || `${kb.files.length} file${kb.files.length === 1 ? "" : "s"}`}</span>
                </span>
              </span>
              <span className="truncate text-[0.875rem]">{uploader}</span>
              <span className="text-[0.875rem]">{uploadedAt(kb.updatedAt)}</span>
              <span className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                <RowMenu
                  items={[
                    { label: "Open", icon: <FolderOpen />, onSelect: () => onOpen(kb.key) },
                    ...(canManage ? [{ label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => onDelete(kb) }] : []),
                  ]}
                />
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
        {shown.length === 0 && <p className="px-5 py-10 text-center text-[0.8125rem] text-rf-muted">No knowledge base matches “{query}”.</p>}
      </div>
    </div>
  );
}
