"use client";

import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../motion";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/Dialog";
import { LineTabs } from "../ui/PillTabs";
import { useToast } from "../ui/Toast";
import { formatPhone } from "@/lib/format";
import { AgentTarget, checkTarget, EMPTY_TARGET, targetNumbers, type Target, type TargetErrors } from "../deploy/kit/AgentTarget";
import { Field, TextInput, Toggle } from "../deploy/kit/Field";
import { errorOf, send } from "../deploy/kit/send";
import { StepFooter } from "../deploy/kit/Table";
import type { AgentChoice, NumberChoice } from "../deploy/kit/types";
import { AvailabilityStep, DEFAULT_AVAILABILITY, describeAvailability, type Availability } from "./Availability";

type Step = "agent" | "availability" | "review";
const STEPS: { value: Step; label: string }[] = [
  { value: "agent", label: "Agent" },
  { value: "availability", label: "Availability" },
  { value: "review", label: "Review & Deploy" },
];

export type Deployed = { name: string; agentId: string; numberIds: string[] };

/**
 * "Create inbound": name it, pick the agent, its version and the numbers it answers; then when it
 * answers; then review and deploy, which points each number's incoming calls at the agent.
 */
export function CreateInboundDialog({ open, onClose, agents, numbers, onDeployed }: { open: boolean; onClose: () => void; agents: AgentChoice[]; numbers: NumberChoice[]; onDeployed: (d: Deployed) => void }) {
  const toast = useToast();
  const [step, setStep] = useState<Step>("agent");
  const [name, setName] = useState("");
  const [target, setTarget] = useState<Target>(EMPTY_TARGET);
  const [availability, setAvailability] = useState<Availability>(DEFAULT_AVAILABILITY);
  const [advanced, setAdvanced] = useState(false);
  const [record, setRecord] = useState(true);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const targetErrors: TargetErrors = tried ? checkTarget(target, numbers, agents) : {};
  const nameError = tried && name.trim().length < 2 ? "Name is required" : undefined;
  const version = agents.find((a) => a.id === target.agentId)?.versions.find((v) => v.value === target.version);
  const blocked = Boolean(version && !version.committed);
  const index = STEPS.findIndex((s) => s.value === step);
  const picked = targetNumbers(target, numbers);
  const agent = agents.find((a) => a.id === target.agentId);

  function reset() {
    setStep("agent");
    setName("");
    setTarget(EMPTY_TARGET);
    setAvailability(DEFAULT_AVAILABILITY);
    setTried(false);
    setBusy(false);
  }

  function close() {
    onClose();
    window.setTimeout(reset, 250);
  }

  function next() {
    if (step === "agent") {
      setTried(true);
      const errors = checkTarget(target, numbers, agents);
      if (name.trim().length < 2 || Object.keys(errors).length) return;
      setStep("availability");
      return;
    }
    if (step === "availability") return setStep("review");
    void deploy();
  }

  async function deploy() {
    if (!agent) return;
    setBusy(true);
    for (const number of picked) {
      const answer = await send(`/api/phone-numbers/${number.id}`, "PATCH", { agentId: agent.id, incomingOn: true });
      if (!answer.ok) {
        setBusy(false);
        toast(errorOf(answer, `Couldn't deploy on ${formatPhone(number.number)}.`), "error");
        return;
      }
    }
    toast(`${name.trim()} is live on ${picked.length} number${picked.length === 1 ? "" : "s"}`);
    onDeployed({ name: name.trim(), agentId: agent.id, numberIds: picked.map((n) => n.id) });
    close();
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Create inbound"
      width="max-w-[36.25rem]"
      footer={
        <StepFooter step={index + 1} of={STEPS.length}>
          <Button variant="outline" onClick={index === 0 ? close : () => setStep(STEPS[index - 1]!.value)}>
            {index === 0 ? "Cancel" : "Back"}
          </Button>
          <Button onClick={next} disabled={blocked || busy}>
            {step === "review" ? (busy ? "Deploying…" : "Deploy") : "Next"}
          </Button>
        </StepFooter>
      }
    >
      <LineTabs stretch tabs={STEPS} value={step} className="mb-5" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={ease.fast}>
          {step === "agent" && (
            <div className="space-y-4">
              <Field label="Name" required error={nameError}>
                {(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter deployment name" invalid={Boolean(nameError)} />}
              </Field>
              <AgentTarget agents={agents} numbers={numbers} value={target} onChange={setTarget} errors={targetErrors} />
              <div className="border-t border-rf-line pt-1">
                <button type="button" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced} className="flex w-full items-center justify-between py-2 text-[0.7813rem] font-medium">
                  Advanced
                  <ChevronDown className={cn("size-4 text-rf-muted transition-transform duration-150", advanced && "rotate-180")} />
                </button>
                <AnimatePresence initial={false}>
                  {advanced && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={ease.soft} className="overflow-hidden">
                      <div className="flex items-center justify-between gap-4 rounded-2xl bg-rf-tile px-4 py-3">
                        <p className="text-[0.7813rem] font-medium">Record calls</p>
                        <Toggle on={record} onChange={setRecord} label="Record calls" />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
          {step === "availability" && <AvailabilityStep value={availability} onChange={setAvailability} />}
          {step === "review" && (
            <dl className="divide-y divide-rf-line rounded-2xl border border-rf-line">
              {[
                ["Name", name.trim()],
                ["Agent", `${agent?.name ?? "—"} · ${version?.label ?? ""}`],
                ["Phone numbers", picked.map((n) => formatPhone(n.number)).join(", ")],
                ["Availability", describeAvailability(availability)],
                ["Recording", record ? "On" : "Off"],
              ].map(([label, text]) => (
                <div key={label} className="flex items-start justify-between gap-6 px-4 py-3 text-[0.7813rem]">
                  <dt className="text-rf-muted">{label}</dt>
                  <dd className="text-right font-medium">{text}</dd>
                </div>
              ))}
            </dl>
          )}
        </motion.div>
      </AnimatePresence>
    </Dialog>
  );
}
