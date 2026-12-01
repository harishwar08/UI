"use client";

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { ease } from "../../motion";
import { IconButton } from "../../ui/Button";
import { MenuItem, Popover } from "./Popover";

/** The editor's tables: a rounded bordered card, a grey header row, rows that tint on hover. */
export function TableCard({ columns, template, children }: { columns: string[]; template: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-rf-line bg-rf-card">
      <div className="grid items-center border-b border-rf-line px-4 py-3 text-[0.8125rem] text-rf-ink-2" style={{ gridTemplateColumns: template }}>
        {columns.map((c, i) => (
          <span key={`${c}-${i}`}>{c}</span>
        ))}
      </div>
      <div className="p-1">
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </div>
    </div>
  );
}

export function TableRow({ template, children, id }: { template: string; children: ReactNode; id: string }) {
  return (
    <motion.div
      key={id}
      layout
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={ease.soft}
      className="overflow-hidden"
    >
      <div className="grid min-h-[3.5rem] items-center rounded-xl px-3 py-2 text-[0.8125rem] transition-colors duration-150 hover:bg-rf-tile" style={{ gridTemplateColumns: template }}>
        {children}
      </div>
    </motion.div>
  );
}

/** A row's "..." menu: Edit and Delete. */
export function RowMenu({ onEdit, onDelete }: { onEdit?: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex justify-end">
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        align="right"
        className="w-[9.375rem]"
        trigger={
          <IconButton label="Row actions" className="size-7" onClick={() => setOpen((o) => !o)}>
            <MoreHorizontal className="size-4" />
          </IconButton>
        }
      >
        {onEdit && (
          <MenuItem icon={<Pencil />} onClick={() => (setOpen(false), onEdit())}>
            Edit
          </MenuItem>
        )}
        <MenuItem icon={<Trash2 />} danger onClick={() => (setOpen(false), onDelete())}>
          Delete
        </MenuItem>
      </Popover>
    </div>
  );
}

/** The bar over each tab: segmented tabs on the left, search and the main action on the right. */
export function TabToolbar({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      {left}
      <div className="flex items-center gap-2">{right}</div>
    </div>
  );
}
