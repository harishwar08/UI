"use client";

import { Mic, MicOff, PhoneOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import { ease } from "../../../motion";
import { Button, IconButton } from "../../../ui/Button";
import { VoiceBars } from "../../../ui/VoiceBars";

const CONNECT_MS = 1200;

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * "Voice": talk to the agent from the browser. The call here is a preview: it connects, shows the
 * greeting and counts the time; real voice tests ring a phone from the Phone tab.
 */
export function VoiceMode({ greeting, setup }: { greeting: string; setup: ReactNode }) {
  const [state, setState] = useState<"idle" | "connecting" | "live">("idle");
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (state === "connecting") {
      const t = window.setTimeout(() => setState("live"), CONNECT_MS);
      return () => window.clearTimeout(t);
    }
    if (state === "live") {
      const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
      return () => window.clearInterval(t);
    }
  }, [state]);

  const end = () => {
    setState("idle");
    setSeconds(0);
    setMuted(false);
  };

  const label = state === "idle" ? "Start a call to test the agent" : state === "connecting" ? "Connecting…" : clock(seconds);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <VoiceBars active={state === "live" && !muted} />
        <p className="text-[0.875rem] tabular-nums text-rf-ink-2">{label}</p>
        <AnimatePresence>
          {state === "live" && greeting && (
            <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ease.soft} className="mx-6 max-w-[20rem] rounded-2xl bg-rf-tile px-3.5 py-2.5 text-center text-[0.8125rem] leading-relaxed text-rf-ink-2">
              {greeting}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      <div className="space-y-2.5">
        {state === "idle" && setup}
        {state === "idle" ? (
          <Button size="lg" className="h-10 w-full" onClick={() => setState("connecting")}>
            Start Call
          </Button>
        ) : (
          <div className="flex gap-2">
            <IconButton label={muted ? "Unmute" : "Mute"} onClick={() => setMuted((m) => !m)} className="size-10 border border-rf-line">
              {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </IconButton>
            <Button variant="danger" size="lg" className="h-10 flex-1" icon={<PhoneOff className="size-4" />} onClick={end}>
              End Call
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
