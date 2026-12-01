"use client";

import { Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import type { AgentConfig } from "@/lib/studio/agent-config";

import { SearchPill } from "../../../home/Recents";
import { ease } from "../../../motion";
import { Button } from "../../../ui/Button";
import { PillTabs } from "../../../ui/PillTabs";
import { useToast } from "../../../ui/Toast";
import { TOOL_KINDS, newId, type CustomTool, type ToolKind } from "../../fixtures";
import { Toggle } from "../../ui/controls";
import { RowMenu, TabToolbar, TableCard, TableRow } from "../../ui/Table";
import type { AgentDraft } from "../useAgentDraft";
import { AddToolDialog, TOOL_ICONS } from "./AddToolDialog";
import { ChecklistArt } from "./EmptyArt";
import { ToolSheet } from "./ToolSheet";

type Actions = AgentConfig["actions"];
type SystemKey = "endCall" | "transfer" | "voicemail" | "wait" | "keypad";

// The agent's built-in actions, the same switches the Studio's Actions tab sets.
const SYSTEM: { key: SystemKey; name: string; detail: string }[] = [
  { key: "endCall", name: "end_call", detail: "Hang up once the conversation is over." },
  { key: "transfer", name: "transfer_call", detail: "Put the caller through to a person." },
  { key: "voicemail", name: "voicemail_detection", detail: "End the call when it reaches voicemail." },
  { key: "wait", name: "wait_for_caller", detail: "Hold quietly when the caller asks for a moment." },
  { key: "keypad", name: "press_keypad", detail: "Press keys on a phone menu." },
];

function systemOn(actions: Actions, key: SystemKey): boolean {
  if (key === "transfer") return actions.transfer.enabled;
  if (key === "voicemail") return actions.voicemail.enabled;
  return actions[key];
}

function setSystem(actions: Actions, key: SystemKey, on: boolean): Actions {
  if (key === "transfer") return { ...actions, transfer: { ...actions.transfer, enabled: on } };
  if (key === "voicemail") return { ...actions, voicemail: { ...actions.voicemail, enabled: on } };
  return { ...actions, [key]: on };
}

const COLS = "1.2fr 0.8fr 1.6fr 2.5rem";
const SYS_COLS = "1fr 1.6fr 3.5rem";

/** Tools: the owner's own tools (custom) and the agent's built-in actions (system). */
export function ToolsTab({ draft, tools, onTools }: { draft: AgentDraft; tools: CustomTool[]; onTools: (tools: CustomTool[]) => void }) {
  const toast = useToast();
  const [tab, setTab] = useState<"custom" | "system">("custom");
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const [sheet, setSheet] = useState<{ kind: ToolKind; open: boolean; n: number }>({ kind: "api", open: false, n: 0 });
  const q = query.trim().toLowerCase();
  const shown = tools.filter((t) => t.name.includes(q));
  const actions = draft.config.actions;

  const openAdd = () => setPicking(true);
  const empty = tab === "custom" && tools.length === 0;

  return (
    <div className="mx-auto w-full max-w-[51rem]">
      <TabToolbar
        left={
          <PillTabs
            framed
            tabs={[
              { value: "custom", label: "Custom tools" },
              { value: "system", label: "System tools" },
            ]}
            value={tab}
            onChange={setTab}
          />
        }
        right={
          <>
            <SearchPill value={query} onChange={setQuery} className="h-9 w-[15rem]" />
            <Button size="lg" icon={<Plus className="size-4" />} onClick={openAdd}>
              Add tool
            </Button>
          </>
        }
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={empty ? "empty" : tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.soft}>
          {empty ? (
            <div className="flex flex-col items-center pt-12 text-center">
              <ChecklistArt />
              <h3 className="mt-[4.375rem] text-[1.1875rem] font-medium tracking-[-0.01em]">Let your agent take action</h3>
              <p className="mt-2 max-w-[23.75rem] text-[0.875rem] leading-[1.55] text-rf-ink-2">
                Your agent can look up the caller&apos;s orders, verify their ID, or update a booking, and bring it right into the conversation.
              </p>
              <div className="mt-6 flex gap-2">
                <Button variant="outline" size="lg" onClick={() => toast("Docs open in a new tab once they're published", "info")}>
                  Read docs
                </Button>
                <Button size="lg" icon={<Plus className="size-4" />} onClick={openAdd}>
                  Add tool
                </Button>
              </div>
            </div>
          ) : tab === "custom" ? (
            <TableCard columns={["Tool", "Type", "Description", ""]} template={COLS}>
              {shown.map((t) => {
                const Icon = TOOL_ICONS[t.kind];
                return (
                  <TableRow key={t.id} id={t.id} template={COLS}>
                    <span className="flex items-center gap-2.5 truncate font-medium">
                      <span className="flex size-7 items-center justify-center rounded-lg border border-rf-line bg-rf-tile">
                        <Icon className="size-3.5 text-rf-ink-2" />
                      </span>
                      {t.name}
                    </span>
                    <span className="text-rf-ink-2">{TOOL_KINDS.find((k) => k.kind === t.kind)?.name}</span>
                    <span className="line-clamp-2 pr-4 text-rf-ink-2">{t.description}</span>
                    <RowMenu onDelete={() => onTools(tools.filter((x) => x.id !== t.id))} />
                  </TableRow>
                );
              })}
            </TableCard>
          ) : (
            <TableCard columns={["Tool", "What it does", ""]} template={SYS_COLS}>
              {SYSTEM.filter((s) => s.name.includes(q)).map((s) => (
                <TableRow key={s.key} id={s.key} template={SYS_COLS}>
                  <span className="font-medium">{s.name}</span>
                  <span className="text-rf-ink-2">{s.detail}</span>
                  <Toggle
                    on={systemOn(actions, s.key)}
                    label={s.name}
                    onChange={(on) => draft.update((c) => ({ ...c, actions: setSystem(c.actions, s.key, on) }))}
                  />
                </TableRow>
              ))}
            </TableCard>
          )}
        </motion.div>
      </AnimatePresence>

      <AddToolDialog
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(k) => {
          setPicking(false);
          setSheet((s) => ({ kind: k, open: true, n: s.n + 1 }));
        }}
      />
      <ToolSheet
          key={`${sheet.kind}-${sheet.n}`}
          kind={sheet.kind}
          open={sheet.open}
          onClose={() => setSheet((s) => ({ ...s, open: false }))}
          onAdd={(tool) => {
            onTools([...tools, { id: newId("tool"), ...tool }]);
            setSheet((s) => ({ ...s, open: false }));
            setTab("custom");
          }}
        />
    </div>
  );
}
