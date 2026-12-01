"use client";

import { Bot, ChevronDown, Pencil, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../../../motion";
import { Button, IconButton } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { newId, type TestCase } from "../../fixtures";
import { FieldLabel, TextArea, TextInput } from "../../ui/controls";

/** "New test · How would you like to create your test?": one case written by hand, or a set made by AI. */
export function TestChooser({ open, onClose, onSingle, onSet }: { open: boolean; onClose: () => void; onSingle: () => void; onSet: () => void }) {
  const card = "flex flex-col rounded-2xl border border-rf-line p-4 text-left transition-colors duration-150 hover:border-rf-line-strong hover:bg-rf-tile";
  return (
    <Dialog open={open} onClose={onClose} title="New test" width="max-w-[32rem]">
      <p className="-mt-1 text-[0.8125rem] text-rf-muted">How would you like to create your test?</p>
      <div className="mt-4 grid grid-cols-2 gap-2.5 pb-1">
        <button type="button" onClick={onSingle} className={card}>
          <Pencil className="size-5 text-rf-ink-2" />
          <span className="mt-4 text-[0.875rem] font-medium">Single test case</span>
          <span className="mt-1 text-[0.8125rem] leading-[1.45] text-rf-ink-2">Describe a flow — AI fills in the test details for you.</span>
        </button>
        <button type="button" onClick={onSet} className={card}>
          <Bot className="size-5 text-rf-ink-2" />
          <span className="mt-4 text-[0.875rem] font-medium">Set of test cases</span>
          <span className="mt-1 line-clamp-2 text-[0.8125rem] leading-[1.45] text-rf-ink-2">AI generates a full suite based on your agent&apos;s instructions.</span>
        </button>
      </div>
    </Dialog>
  );
}

type Behavior = { id: string; text: string; open: boolean };

/** The test form: a name and what the caller does on the left, what the agent should do on the right. */
export function TestForm({ open, backLabel, onBack, onClose, onCreate }: { open: boolean; backLabel: "Back" | "Cancel"; onBack: () => void; onClose: () => void; onCreate: (test: TestCase) => void }) {
  const [name, setName] = useState("");
  const [scenario, setScenario] = useState("");
  const [behaviors, setBehaviors] = useState<Behavior[]>([{ id: newId("b"), text: "", open: true }]);
  const ready = name.trim() && scenario.trim();

  const patch = (id: string, change: Partial<Behavior>) => setBehaviors((all) => all.map((b) => (b.id === id ? { ...b, ...change } : b)));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New test"
      width="max-w-[56.25rem]"
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onBack}>
            {backLabel}
          </Button>
          <Button
            size="lg"
            disabled={!ready}
            onClick={() =>
              onCreate({ id: newId("test"), name: name.trim(), scenario: scenario.trim(), behaviors: behaviors.map((b) => b.text.trim()).filter(Boolean), status: "idle" })
            }
          >
            Create test
          </Button>
        </>
      }
    >
      <div className="grid min-h-[20rem] grid-cols-2 gap-5">
        <div className="flex flex-col">
          <FieldLabel htmlFor="test-name">Name</FieldLabel>
          <TextInput id="test-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Handles refund request" />
          <div className="mt-4" />
          <FieldLabel htmlFor="test-scenario">User scenario</FieldLabel>
          <TextArea id="test-scenario" value={scenario} onChange={(e) => setScenario(e.target.value)} placeholder="Describe what the user will say or do..." className="flex-1 resize-none rounded-lg" />
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[0.8125rem] text-rf-ink-2">Expected behaviors</span>
            <Button variant="ghost" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setBehaviors((all) => [...all.map((b) => ({ ...b, open: false })), { id: newId("b"), text: "", open: true }])}>
              Add
            </Button>
          </div>
          <AnimatePresence initial={false}>
            {behaviors.map((b, i) => (
              <motion.div key={b.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={ease.soft} className="overflow-hidden border-b border-rf-line">
                <div className="flex items-center py-2">
                  <button type="button" onClick={() => patch(b.id, { open: !b.open })} className="flex flex-1 items-center justify-between text-left text-[0.8438rem]">
                    <span className="truncate">{!b.open && b.text ? b.text : `Behavior ${i + 1}`}</span>
                    <ChevronDown className={`size-4 text-rf-muted transition-transform ${b.open ? "rotate-180" : ""}`} />
                  </button>
                  {behaviors.length > 1 && (
                    <IconButton label={`Remove behavior ${i + 1}`} className="size-6" onClick={() => setBehaviors((all) => all.filter((x) => x.id !== b.id))}>
                      <X className="size-3.5" />
                    </IconButton>
                  )}
                </div>
                {b.open && <TextArea rows={4} value={b.text} onChange={(e) => patch(b.id, { text: e.target.value })} placeholder="What the agent should do..." className="mb-3 rounded-lg" />}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </Dialog>
  );
}
