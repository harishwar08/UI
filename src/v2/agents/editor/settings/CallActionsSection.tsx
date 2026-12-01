"use client";

import { ChevronDown, ChevronUp, GripVertical, Languages, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { LIMITS } from "@/lib/studio/agent-config";

import { ease } from "../../../motion";
import { Button, IconButton } from "../../../ui/Button";
import { useToast } from "../../../ui/Toast";
import { newId } from "../../fixtures";
import { SettingGroup, SettingRow, TextArea, Toggle } from "../../ui/controls";
import type { AgentDraft } from "../useAgentDraft";
import type { SettingsExtras } from "./extras";

type Props = { draft: AgentDraft; extras: SettingsExtras; setExtras: (patch: Partial<SettingsExtras>) => void };

const NUDGE_ON_SECONDS = 8;
const MAX_NUDGES = 3;

/** A number with small up/down arrows, as beside "after 5 seconds" and "Max call length". */
function Stepper({ value, min, max, onChange, label, wide }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string; wide?: boolean }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n))));
  return (
    <div className={`flex h-9 items-center rounded-full border border-rf-line bg-rf-card pl-4 pr-1.5 ${wide ? "w-[11.25rem]" : "w-[4.5rem]"}`}>
      <input aria-label={label} type="number" value={value} min={min} max={max} onChange={(e) => set(Number(e.target.value))} className="min-w-0 flex-1 bg-transparent text-[0.8438rem] tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
      <span className="flex flex-col">
        <button type="button" aria-label={`More ${label}`} onClick={() => set(value + 1)} className="text-rf-muted hover:text-rf-ink">
          <ChevronUp className="size-3" />
        </button>
        <button type="button" aria-label={`Less ${label}`} onClick={() => set(value - 1)} className="text-rf-muted hover:text-rf-ink">
          <ChevronDown className="size-3" />
        </button>
      </span>
    </div>
  );
}

/** In call actions: nudging quiet callers, hanging up, voicemail, forwarding and the call limit. */
export function CallActionsSection({ draft, extras, setExtras }: Props) {
  const toast = useToast();
  const { behaviour, actions } = draft.config;
  const nudging = behaviour.checkInAfterSeconds > 0;
  const setBehaviour = (patch: Partial<typeof behaviour>) => draft.update((c) => ({ ...c, behaviour: { ...c.behaviour, ...patch } }));
  const setActions = (patch: Partial<typeof actions>) => draft.update((c) => ({ ...c, actions: { ...c.actions, ...patch } }));
  const seconds = Math.max(LIMITS.checkInAfterSeconds.min, behaviour.checkInAfterSeconds);

  return (
    <SettingGroup title="In call actions">
      <SettingRow title="Nudge quiet callers" hint="Speak up if the caller goes silent for a while">
        <Toggle on={nudging} onChange={(on) => setBehaviour({ checkInAfterSeconds: on ? NUDGE_ON_SECONDS : 0 })} label="Nudge quiet callers" />
      </SettingRow>
      <AnimatePresence initial={false}>
        {nudging && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={ease.soft} className="overflow-hidden">
            <div className="mb-2 rounded-2xl bg-rf-tile px-4 py-4">
              {extras.nudges.map((n, i) => (
                <div key={n.id} className={i > 0 ? "mt-4" : ""}>
                  <p className="flex items-center gap-1.5 text-[0.8438rem] text-rf-ink-2">
                    <GripVertical className="size-3.5 text-rf-muted" /> Message {i + 1}
                    {i > 0 && (
                      <IconButton label={`Remove message ${i + 1}`} className="ml-auto size-6" onClick={() => setExtras({ nudges: extras.nudges.filter((x) => x.id !== n.id) })}>
                        <X className="size-3.5" />
                      </IconButton>
                    )}
                  </p>
                  <div className="mt-2.5 flex items-center gap-3">
                    <input
                      aria-label={`Message ${i + 1}`}
                      value={n.text}
                      onChange={(e) => setExtras({ nudges: extras.nudges.map((x) => (x.id === n.id ? { ...x, text: e.target.value } : x)) })}
                      className="h-9 min-w-0 flex-1 rounded-full border border-rf-line bg-rf-card px-3.5 text-[0.8438rem] outline-none focus:border-rf-ink-2"
                    />
                    <Languages className="size-4 text-rf-ink-2" />
                    <span className="text-[0.8438rem] text-rf-ink-2">after</span>
                    <Stepper label="seconds" value={seconds} min={LIMITS.checkInAfterSeconds.min} max={LIMITS.checkInAfterSeconds.max} onChange={(checkInAfterSeconds) => setBehaviour({ checkInAfterSeconds })} />
                    <span className="text-[0.8438rem] text-rf-ink-2">seconds</span>
                  </div>
                </div>
              ))}
              <div className="mt-4 flex gap-2">
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={extras.nudges.length >= MAX_NUDGES}
                  icon={<Plus className="size-4" />}
                  onClick={() => setExtras({ nudges: [...extras.nudges, { id: newId("nudge"), text: "" }] })}
                >
                  Add More
                </Button>
                <Button variant="secondary" size="lg" icon={<Languages className="size-4" />} onClick={() => toast("Translations regenerated")}>
                  Regenerate Translations
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <SettingRow title="Hang up after unanswered nudges" hint="End the call if the caller still doesn't respond">
        <Toggle on={extras.hangUpAfterNudges} onChange={(hangUpAfterNudges) => setExtras({ hangUpAfterNudges })} label="Hang up after unanswered nudges" />
      </SettingRow>
      <SettingRow title="Voicemail" hint="Leave a message when voicemail is detected">
        <Toggle on={actions.voicemail.enabled} onChange={(enabled) => setActions({ voicemail: { ...actions.voicemail, enabled } })} label="Voicemail" />
      </SettingRow>
      <SettingRow title="Voicemail message" hint="What the agent says on voicemail" className="items-start">
        <TextArea
          aria-label="Voicemail message"
          rows={2}
          maxLength={LIMITS.voicemailMessage}
          value={actions.voicemail.message}
          placeholder="Hey, seems like I have reached your voicemail. I shall call you back at a later time"
          onChange={(e) => setActions({ voicemail: { ...actions.voicemail, message: e.target.value } })}
          className="w-[16.6875rem] rounded-lg"
        />
      </SettingRow>
      <SettingRow title="Call forwarding" hint="Transfer the caller to a human agent when the AI triggers a transfer. Only supported for telephony calls.">
        <Toggle on={actions.transfer.enabled} onChange={(enabled) => setActions({ transfer: { ...actions.transfer, enabled } })} label="Call forwarding" />
      </SettingRow>
      <SettingRow title="Max call length" hint={`Ends the call after this many minutes (up to ${LIMITS.maxCallMinutes.max})`}>
        <Stepper wide label="minutes" value={behaviour.maxCallMinutes} min={LIMITS.maxCallMinutes.min} max={LIMITS.maxCallMinutes.max} onChange={(maxCallMinutes) => setBehaviour({ maxCallMinutes })} />
      </SettingRow>
    </SettingGroup>
  );
}
