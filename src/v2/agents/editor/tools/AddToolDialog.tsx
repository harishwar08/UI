"use client";

import { Check, Cylinder, Link2, Shield, Webhook, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";

import { rise } from "../../../motion";
import { Dialog } from "../../../ui/Dialog";
import { TOOL_KINDS, type ToolKind } from "../../fixtures";

const ICONS: Record<ToolKind, LucideIcon> = { api: Link2, validator: Check, verifier: Shield, mock: Cylinder, mcp: Webhook };

/** "Add a tool": five kinds of tool as cards, two rows of three. */
export function AddToolDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (kind: ToolKind) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Add a tool" width="max-w-[42.5rem]">
      <div className="grid grid-cols-3 gap-2 pb-2">
        {TOOL_KINDS.map((t, i) => {
          const Icon = ICONS[t.kind];
          return (
            <motion.button
              key={t.kind}
              type="button"
              variants={rise}
              initial="hidden"
              animate="show"
              custom={i}
              onClick={() => onPick(t.kind)}
              className="flex min-h-[10.625rem] flex-col rounded-xl border border-rf-line p-4 text-left transition-colors duration-150 hover:border-rf-line-strong hover:bg-rf-tile"
            >
              <span className="flex size-[2.625rem] items-center justify-center rounded-xl border border-rf-line bg-rf-tile">
                <Icon className="size-[1.125rem] text-rf-ink-2" />
              </span>
              <span className="mt-4 text-[0.875rem] font-medium">{t.name}</span>
              <span className="mt-2 text-[0.8438rem] leading-[1.5] text-rf-ink-2">{t.detail}</span>
            </motion.button>
          );
        })}
      </div>
    </Dialog>
  );
}

export { ICONS as TOOL_ICONS };
