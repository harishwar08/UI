"use client";

import { Braces, Settings, SquareCheck, Type, Wrench, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { StudioAgentView } from "@/lib/studio/load";

import { ease, spring } from "../../motion";
import { cn } from "../../ui/cn";
import { useToast } from "../../ui/Toast";
import { DEFAULT_OUTPUTS, type CustomTool, type TestCase } from "../fixtures";
import { AskPanel } from "./AskPanel";
import { EditorHeader } from "./EditorHeader";
import { InstructionsTab } from "./InstructionsTab";
import { DEFAULT_EXTRAS, type SettingsExtras } from "./settings/extras";
import { SettingsTab } from "./settings/SettingsTab";
import { TestPanel } from "./test/TestPanel";
import { TestsTab, type TestRun } from "./tests/TestsTab";
import { ToolsTab } from "./tools/ToolsTab";
import { useAgentDraft } from "./useAgentDraft";
import { VariablesTab, type VariablesState } from "./variables/VariablesTab";

export type EditorTab = "instructions" | "variables" | "tools" | "settings" | "tests";

const TABS: { value: EditorTab; label: string; icon: LucideIcon }[] = [
  { value: "instructions", label: "Instructions", icon: Type },
  { value: "variables", label: "Variables", icon: Braces },
  { value: "tools", label: "Tools", icon: Wrench },
  { value: "settings", label: "Settings", icon: Settings },
  { value: "tests", label: "Automated tests", icon: SquareCheck },
];

const SAVED_TOAST_MS = 900;
const REVIEW_PROMPT = "Review this agent and tighten its greeting and instructions.";

function seedVariables(): VariablesState {
  return {
    inputs: [
      { id: "in-customer", name: "customer_name", value: "", inContext: true },
      { id: "in-business", name: "business_name", value: "", inContext: true },
    ],
    outputs: DEFAULT_OUTPUTS,
    goal: null,
  };
}

/** Local edits that only live in the editor: a short "Changes saved" after each burst of changes. */
function useSavedToast(): () => void {
  const toast = useToast();
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => toast("Changes saved", "success"), SAVED_TOAST_MS);
  };
}

function SideNav({ tab, onTab }: { tab: EditorTab; onTab: (t: EditorTab) => void }) {
  return (
    <nav aria-label="Agent sections" className="w-[10.5rem] shrink-0 space-y-0.5 px-2 pt-2">
      {TABS.map(({ value, label, icon: Icon }) => {
        const active = value === tab;
        return (
          <button
            key={value}
            type="button"
            onClick={() => onTab(value)}
            aria-current={active ? "page" : undefined}
            className={cn("relative flex h-8 w-full items-center gap-2 rounded-full px-3 text-[0.8125rem] transition-colors", active ? "font-medium text-rf-ink" : "text-rf-ink-2 hover:text-rf-ink")}
          >
            {active && <motion.span layoutId="editor-tab" transition={spring.pill} className="absolute inset-0 rounded-full bg-rf-pill" />}
            <Icon className="relative size-4" />
            <span className="relative">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** The full-screen agent editor: section nav, the section, and the Ask AI or Test Agent panel. */
export function AgentEditor({ initial, initialTab, initialPrompt }: { initial: StudioAgentView; initialTab: EditorTab; initialPrompt: string | null }) {
  const draft = useAgentDraft(initial);
  const savedToast = useSavedToast();
  const [tab, setTab] = useState<EditorTab>(initialTab);
  const [panel, setPanel] = useState<"ask" | "test" | null>(initialPrompt ? "ask" : null);
  const [prompt, setPrompt] = useState<string | null>(initialPrompt);
  const [variables, setVariables] = useState<VariablesState>(seedVariables);
  const [tools, setTools] = useState<CustomTool[]>([]);
  const [tests, setTests] = useState<TestCase[]>([]);
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [extras, setExtras] = useState<SettingsExtras>(DEFAULT_EXTRAS);

  const local = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    savedToast();
  };

  return (
    <div className="fixed inset-1.5 z-[60] flex flex-col overflow-hidden rounded-xl border border-rf-line bg-rf-panel shadow-[0_1px_3px_rgb(0_0_0/0.04)]">
      <EditorHeader draft={draft} askOpen={panel === "ask"} testOpen={panel === "test"} onAsk={() => setPanel("ask")} onTest={() => setPanel("test")} />
      <div className="flex min-h-0 flex-1">
        <SideNav tab={tab} onTab={setTab} />
        <main className="rf-scroll min-w-0 flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.fast} className="h-full">
              {tab === "instructions" && (
                <InstructionsTab
                  draft={draft}
                  onReview={() => {
                    setPrompt(REVIEW_PROMPT);
                    setPanel("ask");
                  }}
                />
              )}
              {tab === "variables" && <VariablesTab state={variables} onChange={local(setVariables)} />}
              {tab === "tools" && <ToolsTab draft={draft} tools={tools} onTools={local(setTools)} />}
              {tab === "settings" && <SettingsTab draft={draft} extras={extras} onExtras={local(setExtras)} />}
              {tab === "tests" && <TestsTab config={draft.config} tests={tests} runs={runs} onTests={setTests} onRuns={setRuns} />}
            </motion.div>
          </AnimatePresence>
        </main>
        <AskPanel key={prompt ?? "ask"} open={panel === "ask"} onClose={() => setPanel(null)} draft={draft} initialPrompt={prompt} />
        <TestPanel open={panel === "test"} onClose={() => setPanel(null)} draft={draft} variables={variables.inputs} />
      </div>
    </div>
  );
}
