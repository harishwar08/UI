"use client";

import { ArrowUpRight, Info, Lock, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../motion";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { LineTabs } from "../ui/PillTabs";
import { useToast } from "../ui/Toast";
import { CheckRow, Field, SecretInput, TextInput } from "../deploy/kit/Field";
import { Select } from "../deploy/kit/Select";
import { errorOf, send } from "../deploy/kit/send";
import type { AgentChoice, NumberChoice } from "../deploy/kit/types";
import { TELEPHONY } from "./OptionCards";

type Telephony = (typeof TELEPHONY)[number];

/** "Connect a provider": pick the telephony provider, which opens its own three-step connect. */
export function PickProviderDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (t: Telephony) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Connect a provider" description="Select your telephony provider and import your numbers." width="max-w-[31.25rem]">
      <div className="pb-48">
        <Field label="Telephony provider">
          {(id) => (
            <Select
              id={id}
              value={null}
              placeholder="Select a provider"
              options={TELEPHONY.map((t) => ({ value: t.name, label: t.name, icon: <span className={`size-2 rounded-full ${t.dot}`} /> }))}
              onChange={(name) => onPick(TELEPHONY.find((t) => t.name === name)!)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}

type Step = "credentials" | "details" | "configure";
const STEPS: { value: Step; label: string }[] = [
  { value: "credentials", label: "Get credentials" },
  { value: "details", label: "Enter details" },
  { value: "configure", label: "Configure" },
];

const TRANSPORTS = [
  { value: "tcp", label: "TCP" },
  { value: "udp", label: "UDP" },
  { value: "tls", label: "TLS" },
];

/**
 * "Connect Exotel": where to find the SIP login, then the number and its login, then how many calls
 * it carries and which agent uses it. Saving connects the number.
 */
export function ConnectProviderDialog({ telephony, onClose, agents, onConnected }: { telephony: Telephony | null; onClose: () => void; agents: AgentChoice[]; onConnected: (n: NumberChoice) => void }) {
  const toast = useToast();
  const [step, setStep] = useState<Step>("credentials");
  const [ready, setReady] = useState(false);
  const [form, setForm] = useState({ connection: "", number: "", sipAddress: "", sipUsername: "", sipPassword: "", channels: "1", transport: "tcp", agentId: "" });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = telephony?.name ?? "";
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const errors = tried && step === "details" ? { number: form.number.trim() ? undefined : "Phone number is required", sipAddress: form.sipAddress.trim() ? undefined : "SIP address is required" } : {};
  const index = STEPS.findIndex((s) => s.value === step);

  function close() {
    onClose();
    window.setTimeout(() => {
      setStep("credentials");
      setReady(false);
      setTried(false);
      setBusy(false);
      setForm({ connection: "", number: "", sipAddress: "", sipUsername: "", sipPassword: "", channels: "1", transport: "tcp", agentId: "" });
    }, 250);
  }

  async function connect() {
    if (!telephony) return;
    setBusy(true);
    const saved = await send("/api/phone-numbers", "POST", {
      number: form.number.trim(),
      channels: Number(form.channels),
      provider: telephony.provider,
      sipAddress: form.sipAddress.trim(),
      sipUsername: form.sipUsername.trim(),
      sipPassword: form.sipPassword,
      transport: form.transport,
    });
    const number = saved.data?.number as { id: string; number: string } | undefined;
    if (!saved.ok || !number) {
      setBusy(false);
      return toast(errorOf(saved, "Couldn't connect the number."), "error");
    }
    if (form.agentId) await send(`/api/phone-numbers/${number.id}`, "PATCH", { agentId: form.agentId });
    onConnected({ id: number.id, number: number.number, provider: telephony.provider, agentId: form.agentId || null, incomingOn: true, status: "new", channels: Number(form.channels) });
    toast(`${name} connected`);
    close();
  }

  function next() {
    if (step === "credentials") return setStep("details");
    if (step === "details") {
      setTried(true);
      if (!form.number.trim() || !form.sipAddress.trim()) return;
      return setStep("configure");
    }
    void connect();
  }

  return (
    <Dialog
      open={Boolean(telephony)}
      onClose={close}
      title={`Connect ${name}`}
      width="max-w-[35rem]"
      footer={
        <Button onClick={next} disabled={(step === "credentials" && !ready) || busy}>
          {step === "configure" ? (busy ? "Connecting…" : "Connect") : "Continue"}
        </Button>
      }
    >
      <LineTabs stretch tabs={STEPS} value={step} onChange={(s) => STEPS.findIndex((x) => x.value === s) < index && setStep(s)} className="mb-5" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={ease.fast}>
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[0.9375rem] font-medium">{step === "credentials" ? `Get your ${name} credentials` : step === "details" ? "Enter your credentials" : "Configure your number"}</h3>
              <p className="mt-0.5 text-[0.7813rem] text-rf-muted">{step === "credentials" ? `Get your SIP login from the ${name} dashboard.` : step === "details" ? `Paste the values from your ${name} dashboard.` : "Choose how many calls it carries and the agent that uses it."}</p>
            </div>
            {step !== "configure" && (
              <a href="/docs" target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rf-line px-3 py-1.5 text-[0.75rem] font-medium hover:bg-rf-tile">
                View setup guide <ArrowUpRight className="size-3" />
              </a>
            )}
          </div>

          {step === "credentials" && (
            <div className="space-y-4">
              <ol className="space-y-3.5">
                {[`Sign in to ${name} and open the SIP trunk or SIP credentials page.`, "Copy the SIP address (domain) and create a username and password for the trunk.", "Make sure the trunk can make and receive calls on your number."].map((text, i) => (
                  <li key={text} className="flex gap-3 text-[0.8125rem] text-rf-ink-2">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-rf-tile text-[0.6875rem] font-medium">{i + 1}</span>
                    {text}
                  </li>
                ))}
              </ol>
              <CheckRow checked={ready} onChange={setReady}>
                I&apos;ve created a SIP login with the requisite permissions
              </CheckRow>
              <div className="flex items-start gap-3 rounded-2xl border border-rf-line p-3.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-rf-warn-soft text-rf-warn">
                  <TriangleAlert className="size-4" />
                </span>
                <div>
                  <p className="text-[0.7813rem] font-medium">Turn off call queuing on your provider account</p>
                  <p className="text-[0.75rem] text-rf-muted">If call queuing stays on, calls may fail to connect. Contact your provider to turn it off.</p>
                </div>
              </div>
            </div>
          )}

          {step === "details" && (
            <div className="space-y-3.5">
              <Field label="Connection name">{(id) => <TextInput id={id} value={form.connection} onChange={(e) => set("connection")(e.target.value)} placeholder={`${name} connection`} />}</Field>
              <Field label="Phone number" required error={errors.number} hint="must include +91 or 0 prefix">
                {(id) => <TextInput id={id} value={form.number} onChange={(e) => set("number")(e.target.value)} placeholder="Enter phone number" invalid={Boolean(errors.number)} />}
              </Field>
              <Field label="SIP address" required error={errors.sipAddress} aside={<Info className="size-3.5 text-rf-subtle" />}>
                {(id) => <TextInput id={id} value={form.sipAddress} onChange={(e) => set("sipAddress")(e.target.value)} placeholder="sip.provider.com" invalid={Boolean(errors.sipAddress)} />}
              </Field>
              <Field label="SIP username">{(id) => <TextInput id={id} value={form.sipUsername} onChange={(e) => set("sipUsername")(e.target.value)} placeholder="Enter SIP username" />}</Field>
              <Field label="SIP password">{(id) => <SecretInput id={id} value={form.sipPassword} onChange={(e) => set("sipPassword")(e.target.value)} placeholder="Enter SIP password" />}</Field>
              <p className="flex items-center justify-center gap-1.5 pt-1 text-[0.7188rem] text-rf-muted">
                <Lock className="size-3" /> Encrypted &amp; secure
              </p>
            </div>
          )}

          {step === "configure" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Calls at once">
                {(id) => <Select id={id} searchable={false} value={form.channels} onChange={set("channels")} options={Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />}
              </Field>
              <Field label="Transport">{(id) => <Select id={id} searchable={false} value={form.transport} onChange={set("transport")} options={TRANSPORTS} />}</Field>
              <Field label="Agent" className="col-span-2">
                {(id) => <Select id={id} value={form.agentId || null} placeholder="Select an agent" onChange={set("agentId")} options={agents.map((a) => ({ value: a.id, label: a.name }))} />}
              </Field>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Dialog>
  );
}
