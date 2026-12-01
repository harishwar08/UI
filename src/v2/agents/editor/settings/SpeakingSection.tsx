"use client";

import { AudioLines, Plus } from "lucide-react";
import { useState } from "react";

import { LIMITS } from "@/lib/studio/agent-config";
import { TELUGU_VOICES } from "@/lib/studio/voices";

import { Button } from "../../../ui/Button";
import { useToast } from "../../../ui/Toast";
import { Badge, NumberBox, SettingGroup, SettingRow, Slider, Toggle } from "../../ui/controls";
import type { AgentDraft } from "../useAgentDraft";
import type { SettingsExtras } from "./extras";
import { PronunciationDialog } from "./PronunciationDialog";
import { VoicePicker } from "./VoicePicker";

type Props = { draft: AgentDraft; extras: SettingsExtras; setExtras: (patch: Partial<SettingsExtras>) => void };

/** Speaking: the voice, its speed, pitch and loudness, and the pronunciation dictionary. */
export function SpeakingSection({ draft, extras, setExtras }: Props) {
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [opens, setOpens] = useState(0);
  const { voice } = draft.config;
  const voiceName = extras.voiceName ?? TELUGU_VOICES.find((v) => v.id === voice.voiceId)?.name ?? "Priya";
  const setVoice = (patch: Partial<typeof voice>) => draft.update((c) => ({ ...c, voice: { ...c.voice, ...patch } }));

  return (
    <SettingGroup title="Speaking">
      <SettingRow title="Voice" hint="Who your agent sounds like">
        <Button variant="outline" size="lg" onClick={() => (setOpens((n) => n + 1), setPicking(true))} icon={<AudioLines className="size-4" />}>
          {voiceName}
        </Button>
      </SettingRow>
      <SettingRow title="Per-language voices" badge={<Badge tone="warn">Overrides default voice</Badge>} hint="Use different voices for each language">
        <Toggle on={extras.perLanguageVoices} onChange={(perLanguageVoices) => setExtras({ perLanguageVoices })} label="Per-language voices" />
      </SettingRow>
      <SettingRow title="Speaking speed" hint="How fast the agent talks">
        <Slider label="Speaking speed" className="w-[5.5rem]" min={LIMITS.speed.min} max={LIMITS.speed.max} value={voice.speed} onChange={(speed) => setVoice({ speed })} />
        <NumberBox label="Speaking speed" min={LIMITS.speed.min} max={LIMITS.speed.max} value={voice.speed} onChange={(speed) => setVoice({ speed })} />
        <span className="text-[0.7813rem] text-rf-ink-2">x</span>
      </SettingRow>
      <SettingRow title="Pitch" hint="Higher or lower tone of voice">
        <Slider label="Pitch" className="w-[6rem]" min={-1} max={1} value={extras.pitch} onChange={(pitch) => setExtras({ pitch })} />
        <NumberBox label="Pitch" min={-1} max={1} value={extras.pitch} onChange={(pitch) => setExtras({ pitch })} />
      </SettingRow>
      <SettingRow title="Volume" hint="How loud the agent speaks">
        <Slider label="Volume" className="w-[6rem]" min={LIMITS.volume.min} max={LIMITS.volume.max} value={voice.volume} onChange={(volume) => setVoice({ volume })} />
        <NumberBox label="Volume" digits={1} step={0.1} min={LIMITS.volume.min} max={LIMITS.volume.max} value={voice.volume} onChange={(volume) => setVoice({ volume })} />
      </SettingRow>
      <SettingRow title="Pronunciation dictionary" badge={<Badge>Advanced</Badge>} hint="Upload a dictionary so names and brands are spoken the way you want">
        <Button variant="secondary" size="lg" onClick={() => (setOpens((n) => n + 1), setUploading(true))} icon={<Plus className="size-4" />}>
          {extras.dictionary ?? "Upload dictionary"}
        </Button>
      </SettingRow>

      <VoicePicker
        key={`voice-${opens}`}
        open={picking}
        current={voiceName}
        onClose={() => setPicking(false)}
        onUse={(name) => {
          setPicking(false);
          setExtras({ voiceName: name });
          toast("Changes saved");
        }}
      />
      <PronunciationDialog
        key={`dict-${opens}`}
        open={uploading}
        onClose={() => setUploading(false)}
        onUpload={(dictionary) => {
          setUploading(false);
          setExtras({ dictionary });
          toast("Dictionary uploaded");
        }}
      />
    </SettingGroup>
  );
}
