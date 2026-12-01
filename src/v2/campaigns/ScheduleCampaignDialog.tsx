"use client";

import { User, Workflow } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ease } from "../motion";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { LineTabs } from "../ui/PillTabs";
import { useToast } from "../ui/Toast";
import { AgentTarget, checkTarget, EMPTY_TARGET, SHARED_LINE, targetNumbers, type Target } from "../deploy/kit/AgentTarget";
import { Field, TextInput } from "../deploy/kit/Field";
import { Select } from "../deploy/kit/Select";
import { errorOf, send } from "../deploy/kit/send";
import { StepFooter } from "../deploy/kit/Table";
import type { AgentChoice, NumberChoice } from "../deploy/kit/types";
import { formatPhone } from "@/lib/format";
import { readyContacts, RecipientsStep, type Recipients } from "./RecipientsStep";
import { DEFAULT_SCHEDULE, scheduleProblem, ScheduleStep, type Schedule } from "./ScheduleStep";

type Step = "agent" | "recipients" | "schedule" | "review";
const STEPS: { value: Step; label: string }[] = [
  { value: "agent", label: "Agent" },
  { value: "recipients", label: "Recipients" },
  { value: "schedule", label: "Schedule" },
  { value: "review", label: "Review & Launch" },
];

/** "Schedule campaign": agent and line, the contact list, calling hours, then launch. */
export function ScheduleCampaignDialog({ open, onClose, agents, numbers }: { open: boolean; onClose: () => void; agents: AgentChoice[]; numbers: NumberChoice[] }) {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<Step>("agent");
  const [name, setName] = useState("");
  const [appType, setAppType] = useState<string | null>(null);
  const [target, setTarget] = useState<Target>(EMPTY_TARGET);
  const [recipients, setRecipients] = useState<Recipients | null>(null);
  const [schedule, setSchedule] = useState<Schedule>(DEFAULT_SCHEDULE);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const index = STEPS.findIndex((s) => s.value === step);
  const agent = agents.find((a) => a.id === target.agentId);
  const version = agent?.versions.find((v) => v.value === target.version);
  const contacts = readyContacts(recipients);
  const targetErrors = tried && step === "agent" ? checkTarget(target, numbers, agents) : {};
  const canNext = step === "agent" ? name.trim().length > 0 && Boolean(appType) && !(version && !version.committed) : step === "schedule" ? !scheduleProblem(schedule) : true;

  function close() {
    onClose();
    window.setTimeout(() => {
      setStep("agent");
      setName("");
      setAppType(null);
      setTarget(EMPTY_TARGET);
      setRecipients(null);
      setSchedule(DEFAULT_SCHEDULE);
      setTried(false);
      setBusy(false);
    }, 250);
  }

  function next() {
    setTried(true);
    if (step === "agent") {
      if (Object.keys(checkTarget(target, numbers, agents)).length) return;
      setTried(false);
      return setStep("recipients");
    }
    if (step === "recipients") {
      if (!contacts.length) return;
      setTried(false);
      return setStep("schedule");
    }
    if (step === "schedule") return setStep("review");
    void launch();
  }

  async function launch() {
    if (!agent) return;
    setBusy(true);
    const { when, ...settings } = schedule;
    const created = await send("/api/campaigns", "POST", { name: name.trim(), aiEmployeeId: agent.id, contacts, ...settings });
    const id = typeof created.data?.id === "string" ? created.data.id : null;
    if (!created.ok || !id) {
      setBusy(false);
      return toast(errorOf(created, "Could not create the campaign."), "error");
    }
    if (when === "now") {
      const started = await send(`/api/campaigns/${id}`, "PATCH", { action: "start" });
      if (!started.ok) toast(errorOf(started, "Campaign saved, but it couldn't start."), "error");
    }
    toast(when === "now" ? "Campaign launched" : "Campaign saved as draft");
    router.push(`/dashboard/campaigns/${id}`);
  }

  const line = target.connection === SHARED_LINE ? "RepeatFree shared line" : targetNumbers(target, numbers).map((n) => formatPhone(n.number)).join(", ");

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Schedule campaign"
      width="max-w-[36.25rem]"
      footer={
        <StepFooter step={index + 1} of={STEPS.length}>
          <Button variant="outline" onClick={index === 0 ? close : () => setStep(STEPS[index - 1]!.value)}>
            {index === 0 ? "Cancel" : "Back"}
          </Button>
          <Button onClick={next} disabled={!canNext || busy}>
            {step === "review" ? (busy ? "Launching…" : schedule.when === "now" ? "Launch" : "Save draft") : "Next"}
          </Button>
        </StepFooter>
      }
    >
      <LineTabs stretch tabs={STEPS} value={step} className="mb-5" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={ease.fast}>
          {step === "agent" && (
            <div className="space-y-4">
              <Field label="Campaign name" required>
                {(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter campaign name" />}
              </Field>
              <Field label="Select App-Type" required>
                {(id) => (
                  <Select
                    id={id}
                    searchable={false}
                    value={appType}
                    placeholder="Select an app type"
                    onChange={setAppType}
                    options={[
                      { value: "agent", label: "Agent", icon: <User className="size-3.5 text-rf-muted" /> },
                      { value: "workflow", label: "Workflow", icon: <Workflow className="size-3.5 text-rf-muted" />, disabled: true, hint: "Soon" },
                    ]}
                  />
                )}
              </Field>
              <AnimatePresence initial={false}>
                {appType && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={ease.soft} className="overflow-hidden">
                    <AgentTarget agents={agents} numbers={numbers} value={target} onChange={setTarget} errors={targetErrors} shared />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
          {step === "recipients" && <RecipientsStep value={recipients} onChange={setRecipients} error={tried && !contacts.length ? "Add at least one contact to call" : undefined} />}
          {step === "schedule" && <ScheduleStep value={schedule} onChange={setSchedule} />}
          {step === "review" && (
            <dl className="divide-y divide-rf-line rounded-2xl border border-rf-line">
              {[
                ["Campaign name", name.trim()],
                ["Agent", `${agent?.name ?? "—"} · ${version?.label ?? ""}`],
                ["Calls from", line],
                ["Recipients", `${contacts.length} contact${contacts.length === 1 ? "" : "s"}`],
                ["Calling hours", `${schedule.windowStart}–${schedule.windowEnd} IST · ${schedule.maxConcurrent} at once`],
                ["Tries", `${schedule.maxAttempts} per number`],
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
