"use client";

import { Phone, PhoneCall, PhoneOutgoing, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import type { AgentConfig } from "@/lib/studio/agent-config";
import type { TestCallState } from "@/lib/studio/test-call";

import { ease } from "../../../motion";
import { Button } from "../../../ui/Button";
import { AddNumberDialog } from "./AddNumberDialog";

const POLL_MS = 3000;

/** "Phone": rings a real number from a test copy of the agent with the current draft. */
export function PhoneMode({ employeeId, config, setup }: { employeeId: string; config: AgentConfig; setup: ReactNode }) {
  const [number, setNumber] = useState<string | null>(null);
  const [callToOpen, setCallToOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [callId, setCallId] = useState<string | null>(null);
  const [call, setCall] = useState<TestCallState | null>(null);

  // The number the last test call rang, as the Studio offers it.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio/test-phone", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { lastNumber?: string | null } | null) => setNumber(data?.lastNumber?.replace(/^\+91/, "") || null))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!callId) return;
    let stopped = false;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const res = await fetch(`/api/studio/agents/${employeeId}/test-call?call=${encodeURIComponent(callId)}`, { cache: "no-store" });
        const data = res.ok ? ((await res.json()) as TestCallState) : null;
        if (stopped) return;
        if (data) setCall(data);
        if (data?.state === "ended") return;
      } catch {
        // Tried again on the next tick.
      }
      if (!stopped) timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [callId, employeeId]);

  const place = async () => {
    if (!number) return;
    setBusy(true);
    setError("");
    setCall(null);
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/test-call`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ config, phone: number }) });
      const data = (await res.json().catch(() => null)) as { callId?: string; error?: string; errors?: { message: string }[] } | null;
      if (!res.ok || !data?.callId) {
        setError(data?.errors?.[0]?.message ?? data?.error ?? "Couldn't place the test call. Try again.");
        return;
      }
      setCall({ state: "ringing", seconds: null, transcript: [], endReason: null });
      setCallId(data.callId);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const live = call && call.state !== "ended";
  const status = !call ? "Enter a number and place an outbound call" : call.state === "ringing" ? `Ringing +91 ${number}…` : call.state === "live" ? "On the call" : call.endReason ?? "Call ended";

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5">
        <span className="flex size-[4.5rem] items-center justify-center rounded-2xl bg-rf-brand-soft">
          {live ? <PhoneCall className="size-8 animate-pulse text-rf-brand" /> : <PhoneOutgoing className="size-8 text-rf-brand" />}
        </span>
        <p className="px-6 text-center text-[0.875rem] text-rf-ink-2">{status}</p>
        {call && call.transcript.length > 0 && (
          <div className="rf-scroll max-h-[15rem] w-full space-y-2 overflow-y-auto px-2">
            {call.transcript.map((line, i) => (
              <p key={i} className={`max-w-[85%] rounded-2xl px-3 py-2 text-[0.7813rem] ${line.role === "agent" ? "bg-rf-tile" : "ml-auto bg-rf-ink text-white"}`}>
                {line.text}
              </p>
            ))}
          </div>
        )}
        {error && <p className="px-6 text-center text-[0.7813rem] text-rf-bad">{error}</p>}
      </div>
      <div className="space-y-2.5">
        <motion.div layout transition={ease.soft} className="overflow-hidden rounded-2xl border border-rf-line bg-rf-card">
          <button type="button" onClick={() => setCallToOpen((o) => !o)} className="flex h-[2.625rem] w-full items-center gap-2 px-3.5 text-left">
            <Phone className="size-4 text-rf-ink-2" />
            <span className="flex-1 text-[0.875rem]">Call to</span>
            {callToOpen ? <span className="text-[0.7188rem] text-rf-subtle">Tap to close</span> : number && <span className="text-[0.75rem] text-rf-muted">+91 {number}</span>}
          </button>
          <AnimatePresence initial={false}>
            {callToOpen && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={ease.soft} className="px-3 pb-3">
                {number ? (
                  <div className="flex h-9 items-center justify-between rounded-full border border-rf-line px-3.5 text-[0.8125rem]">
                    +91 {number}
                    <button type="button" aria-label="Remove number" onClick={() => setNumber(null)} className="text-rf-muted hover:text-rf-ink">
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <Button variant="outline" className="h-9 w-full" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
                    Add a number
                  </Button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
        {!live && setup}
        <Button size="lg" className="h-10 w-full" disabled={!number || busy || !!live} onClick={place}>
          {live ? "Calling…" : "Place Call"}
        </Button>
      </div>
      <AddNumberDialog
        open={adding}
        onClose={() => setAdding(false)}
        onVerified={(phone) => {
          setNumber(phone);
          setAdding(false);
        }}
      />
    </div>
  );
}
