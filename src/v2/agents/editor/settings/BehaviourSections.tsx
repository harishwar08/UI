"use client";

import { Building2, Coffee, Headset, Moon, Pause, Play, Plus, Store, Volume1, VolumeX } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { LIMITS } from "@/lib/studio/agent-config";
import { availableBackgroundSounds, backgroundPreviewUrl, type BackgroundSoundKey } from "@/lib/studio/background-sounds";

import { IconButton } from "../../../ui/Button";
import { SettingGroup, SettingRow, Slider, Toggle } from "../../ui/controls";
import { Select } from "../../ui/Select";
import type { AgentDraft } from "../useAgentDraft";
import { stepWord, type SettingsExtras } from "./extras";

type Props = { draft: AgentDraft; extras: SettingsExtras; setExtras: (patch: Partial<SettingsExtras>) => void };

/** Thinking & knowledge: how creative the agent may be, and the documents it can search. */
export function ThinkingSection({ draft, extras, setExtras }: Props) {
  const t = draft.config.behaviour.temperature;
  return (
    <SettingGroup title="Thinking & knowledge">
      <SettingRow title="Model temperature" hint="Lower stays compliant and consistent; higher is more creative">
        <Slider
          label="Model temperature"
          ticks={5}
          min={LIMITS.temperature.min}
          max={LIMITS.temperature.max}
          value={t}
          caption={stepWord(t, ["Compliant", "Balanced", "Creative"])}
          onChange={(temperature) => draft.update((c) => ({ ...c, behaviour: { ...c.behaviour, temperature } }))}
        />
      </SettingRow>
      <SettingRow title="Knowledge bases" hint="Docs the agent searches to answer factual questions">
        <Select
          label="Knowledge bases"
          className="w-[10.5rem]"
          align="right"
          placeholder="Select knowledge b..."
          value={extras.knowledgeBase}
          options={[
            { value: "price-list", label: "price-list" },
            { value: "store-faq", label: "store-faq" },
          ]}
          onChange={(knowledgeBase) => setExtras({ knowledgeBase })}
        />
        <Link href="/dashboard/knowledge" aria-label="Create knowledge base" className="inline-flex size-9 items-center justify-center rounded-full border border-rf-line text-rf-ink-2 hover:bg-rf-pill">
          <Plus className="size-4" />
        </Link>
      </SettingRow>
    </SettingGroup>
  );
}

/** Listening: barge-in, how soon the agent answers, and what counts as silence. */
export function ListeningSection({ extras, setExtras }: Omit<Props, "draft">) {
  return (
    <SettingGroup title="Listening">
      <SettingRow title="Let callers interrupt" hint="Caller can talk over the agent while it's speaking">
        <Toggle on={extras.interrupt} onChange={(interrupt) => setExtras({ interrupt })} label="Let callers interrupt" />
      </SettingRow>
      <SettingRow title="Eagerness to respond" hint="How quickly the agent replies after a pause. Lower waits less.">
        <Slider label="Eagerness to respond" ticks={5} min={0} max={1} value={extras.eagerness} caption={stepWord(extras.eagerness, ["Quick", "Balanced", "Patient"])} onChange={(eagerness) => setExtras({ eagerness })} />
      </SettingRow>
      <SettingRow title="Volume threshold" hint="Quieter audio below this level counts as silence. Lower includes more noise.">
        <Slider label="Volume threshold" ticks={5} min={0} max={1} value={extras.threshold} caption={stepWord(extras.threshold, ["Sensitive", "Normal", "Strict"])} onChange={(threshold) => setExtras({ threshold })} />
      </SettingRow>
    </SettingGroup>
  );
}

const SOUND_ICONS: Record<BackgroundSoundKey, typeof Building2> = { office: Building2, call_center: Headset, cafe: Coffee, quiet_room: Moon, retail: Store };

/** Environment: a sound played quietly under the call, and how loud it is. */
export function EnvironmentSection({ draft }: { draft: AgentDraft }) {
  const { background } = draft.config.voice;
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const setBackground = (patch: Partial<typeof background>) => draft.update((c) => ({ ...c, voice: { ...c.voice, background: { ...c.voice.background, ...patch } } }));

  useEffect(() => () => audio.current?.pause(), []);
  useEffect(() => {
    if (audio.current) audio.current.volume = background.volume;
  }, [background.volume]);

  const toggle = () => {
    if (playing || background.sound === "none") {
      audio.current?.pause();
      setPlaying(false);
      return;
    }
    audio.current?.pause();
    const el = new Audio(backgroundPreviewUrl(background.sound));
    el.volume = background.volume;
    el.onended = () => setPlaying(false);
    audio.current = el;
    el.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    );
  };

  const options = [
    { value: "none" as const, label: "None", icon: <VolumeX /> },
    ...availableBackgroundSounds().map((s) => {
      const Icon = SOUND_ICONS[s.key];
      return { value: s.key, label: s.label, icon: <Icon /> };
    }),
  ];

  return (
    <SettingGroup title="Environment">
      <SettingRow title="Background sound" hint="Ambient noise behind the agent">
        <Select
          label="Background sound"
          className="w-[12.5rem]"
          align="right"
          value={background.sound}
          options={options}
          onChange={(sound) => {
            audio.current?.pause();
            setPlaying(false);
            setBackground({ sound });
          }}
        />
        <IconButton label={playing ? "Stop preview" : "Play preview"} onClick={toggle} className="size-9 border border-rf-line" disabled={background.sound === "none"}>
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </IconButton>
      </SettingRow>
      <SettingRow title="Background volume" hint="How loud the ambient noise plays">
        <Volume1 className="size-4 text-rf-ink-2" />
        <Slider label="Background volume" className="w-[9.625rem]" min={LIMITS.backgroundVolume.min} max={LIMITS.backgroundVolume.max} value={background.volume} onChange={(volume) => setBackground({ volume })} />
      </SettingRow>
    </SettingGroup>
  );
}
