"use client";

import { ChevronDown, Copy, Pause, Play, Search } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { ease } from "../../../motion";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { useToast } from "../../../ui/Toast";
import { VOICES, type VoiceCard } from "../../fixtures";
import { MenuItem, Popover } from "../../ui/Popover";

const SAMPLE = "नमस्ते, मैं कस्टमर सपोर्ट से कॉल कर रहा हूँ। मैंने आपका अनुरोध देख लिया है और मदद के लिए यहाँ हूँ। आज मैं आपकी कैसे सहायता कर सकता हूँ?";
const SAMPLE_LIMIT = 500;

function Filter<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: T[]; onChange: (v: T | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="right"
      className="w-[10rem]"
      trigger={
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex h-9 w-[6.25rem] items-center justify-between rounded-full border border-rf-line px-3.5 text-[0.8438rem] hover:border-rf-line-strong">
          <span className="truncate">{value ?? label}</span>
          <ChevronDown className={`size-4 text-rf-muted transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      }
    >
      <MenuItem checked={value === null} onClick={() => (onChange(null), setOpen(false))}>
        All {label.toLowerCase()}
      </MenuItem>
      {options.map((o) => (
        <MenuItem key={o} checked={value === o} onClick={() => (onChange(o), setOpen(false))}>
          {o}
        </MenuItem>
      ))}
    </Popover>
  );
}

function VoiceRow({ voice, picked, playing, onPick, onPlay }: { voice: VoiceCard; picked: boolean; playing: boolean; onPick: () => void; onPlay: () => void }) {
  const toast = useToast();
  return (
    <div
      role="option"
      aria-selected={picked}
      tabIndex={0}
      onClick={onPick}
      onKeyDown={(e) => e.key === "Enter" && onPick()}
      className={`flex cursor-pointer gap-3 rounded-xl px-2.5 py-3 transition-colors duration-150 ${picked ? "bg-rf-brand-softer ring-1 ring-rf-brand/25" : "hover:bg-rf-tile"}`}
    >
      <button
        type="button"
        aria-label={playing ? `Stop ${voice.name}` : `Play ${voice.name}`}
        onClick={(e) => {
          e.stopPropagation();
          onPlay();
        }}
        className={`flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-[inset_0_0_0_3px_rgb(255_255_255/0.25)] ${voice.tint}`}
      >
        {playing ? <Pause className="size-3.5 fill-white" /> : <Play className="ml-0.5 size-3.5 fill-white" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[0.9063rem]">
          {voice.name} - {voice.title}
          <button
            type="button"
            aria-label="Copy voice ID"
            onClick={(e) => {
              e.stopPropagation();
              void navigator.clipboard?.writeText(voice.id).then(() => toast("Voice ID copied"));
            }}
            className="text-rf-subtle hover:text-rf-ink"
          >
            <Copy className="size-3" />
          </button>
        </p>
        <p className="mt-0.5 text-[0.8125rem] leading-[1.45] text-rf-ink-2">{voice.description}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[voice.gender, voice.model, voice.use, `Great for ${voice.language}`].map((t) => (
            <span key={t} className="rounded-full bg-rf-pill px-2 py-0.5 text-[0.7188rem] text-rf-ink-2">
              {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The voice library: search, gender and model filters, a sample line, and "Use <name>". */
export function VoicePicker({ open, current, onClose, onUse }: { open: boolean; current: string; onClose: () => void; onUse: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const [gender, setGender] = useState<VoiceCard["gender"] | null>(null);
  const [model, setModel] = useState<VoiceCard["model"] | null>(null);
  const [picked, setPicked] = useState(current);
  const [playing, setPlaying] = useState<string | null>(null);
  const [sample, setSample] = useState(SAMPLE);
  const stopTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (stopTimer.current) window.clearTimeout(stopTimer.current);
    window.speechSynthesis?.cancel();
  }, []);

  const q = query.trim().toLowerCase();
  const shown = VOICES.filter(
    (v) => (!gender || v.gender === gender) && (!model || v.model === model) && (!q || `${v.name} ${v.title} ${v.description} ${v.use}`.toLowerCase().includes(q)),
  );

  // A preview through the browser's own speech until the library streams real samples.
  const play = (voice: VoiceCard) => {
    window.speechSynthesis?.cancel();
    if (playing === voice.id) {
      setPlaying(null);
      return;
    }
    setPlaying(voice.id);
    if (typeof SpeechSynthesisUtterance !== "undefined") {
      const say = new SpeechSynthesisUtterance(sample);
      say.lang = "hi-IN";
      say.pitch = voice.gender === "Female" ? 1.2 : 0.8;
      say.onend = () => setPlaying(null);
      window.speechSynthesis.speak(say);
    } else {
      stopTimer.current = window.setTimeout(() => setPlaying(null), 2500);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} hideClose width="max-w-[42rem]" className="h-[min(45rem,calc(100vh-2rem))]">
      <div className="flex h-full flex-col">
        <div className="flex gap-2">
          <label className="flex h-9 flex-1 items-center gap-2 rounded-full border border-rf-line px-3 focus-within:border-rf-line-strong">
            <Search className="size-4 text-rf-muted" />
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={'Try "hindi collections" or "sales male"'} className="min-w-0 flex-1 bg-transparent text-[0.8438rem] outline-none placeholder:text-rf-subtle" />
          </label>
          <Filter label="Genders" value={gender} options={["Female", "Male"]} onChange={setGender} />
          <Filter label="Models" value={model} options={["Natural", "Natural Pro"]} onChange={setModel} />
        </div>
        <motion.div layout transition={ease.soft} role="listbox" aria-label="Voices" className="rf-scroll -mx-1 mt-2 min-h-0 flex-1 overflow-y-auto px-1">
          {shown.map((v) => (
            <VoiceRow key={v.id} voice={v} picked={picked === v.name} playing={playing === v.id} onPick={() => setPicked(v.name)} onPlay={() => play(v)} />
          ))}
          {shown.length === 0 && <p className="py-10 text-center text-[0.8125rem] text-rf-muted">No voice matches.</p>}
        </motion.div>
        <div className="mt-2 rounded-xl border border-rf-line p-2.5">
          <textarea
            aria-label="Sample line"
            value={sample}
            maxLength={SAMPLE_LIMIT}
            rows={2}
            onChange={(e) => setSample(e.target.value)}
            className="w-full resize-none bg-transparent text-[0.8438rem] leading-relaxed outline-none"
          />
          <div className="mt-2 flex items-center justify-between text-[0.7188rem] text-rf-muted">
            <span>
              {sample.length} / {SAMPLE_LIMIT}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-rf-line px-2 py-0.5">
              Hindi <ChevronDown className="size-3" />
            </span>
          </div>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="secondary" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button size="lg" onClick={() => onUse(picked)}>
            Use {picked}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
