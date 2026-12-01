"use client";

import { History, MessageCircle, Mic, PanelRightClose, Smartphone } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../../../motion";
import { IconButton } from "../../../ui/Button";
import { PillTabs } from "../../../ui/PillTabs";
import { useToast } from "../../../ui/Toast";
import type { InputVariable } from "../../fixtures";
import type { AgentDraft } from "../useAgentDraft";
import { ChatMode } from "./ChatMode";
import { PhoneMode } from "./PhoneMode";
import { SetupCard, type TestSetup } from "./SetupCard";
import { VoiceMode } from "./VoiceMode";

export const TEST_PANEL_WIDTH = "26.5rem";

type Mode = "voice" | "phone" | "chat";

const MODES = [
  { value: "voice" as const, label: <span className="inline-flex items-center gap-1.5"><Mic className="size-3.5" /> Voice</span> },
  { value: "phone" as const, label: <span className="inline-flex items-center gap-1.5"><Smartphone className="size-3.5" /> Phone</span> },
  { value: "chat" as const, label: <span className="inline-flex items-center gap-1.5"><MessageCircle className="size-3.5" /> Chat</span> },
];

/** "Test Agent": the editor's right-hand panel with Voice, Phone and Chat modes. */
export function TestPanel({ open, onClose, draft, variables }: { open: boolean; onClose: () => void; draft: AgentDraft; variables: InputVariable[] }) {
  const toast = useToast();
  const [mode, setMode] = useState<Mode>("voice");
  const [setupOpen, setSetupOpen] = useState(false);
  const [setup, setSetup] = useState<TestSetup>({ language: draft.config.languages.main, values: {} });

  const setupCard = <SetupCard open={setupOpen} onToggle={() => setSetupOpen((o) => !o)} setup={setup} onSetup={setSetup} variables={variables} />;
  const employeeId = draft.view.employeeId;

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          aria-label="Test Agent"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: TEST_PANEL_WIDTH, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={ease.soft}
          className="h-full shrink-0 overflow-hidden border-l border-rf-line"
        >
          <div className="flex h-full flex-col" style={{ width: TEST_PANEL_WIDTH }}>
            <div className="flex h-12 items-center gap-1 px-4">
              <span className="flex-1 text-[0.875rem] font-medium">Test Agent</span>
              <IconButton label="Call history" className="size-7" onClick={() => toast("No test calls yet", "info")}>
                <History className="size-3.5" />
              </IconButton>
              <IconButton label="Close panel" className="size-7" onClick={onClose}>
                <PanelRightClose className="size-4" />
              </IconButton>
            </div>
            <div className="flex justify-center pb-3">
              <PillTabs framed tabs={MODES} value={mode} onChange={setMode} />
            </div>
            <div className="min-h-0 flex-1 px-4 pb-4">
              {mode === "voice" && <VoiceMode greeting={draft.config.script.welcome} setup={setupCard} />}
              {mode === "phone" && <PhoneMode employeeId={employeeId} config={draft.config} setup={setupCard} />}
              {mode === "chat" && <ChatMode employeeId={employeeId} config={draft.config} />}
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
