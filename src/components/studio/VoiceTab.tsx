"use client";

import { useEffect, useRef, useState } from "react";

import { PronunciationsSection } from "@/components/studio/PronunciationsSection";
import { Row, Section, SmallButton, Toggle, input } from "@/components/studio/fields";
import { mixUnder } from "@/components/studio/mix-under";
import { problemOf, useSamplePlayer, voiceSample } from "@/components/studio/useSamplePlayer";
import { LIMITS, STUDIO_LANGUAGES, spokenWelcome, type AgentConfig, type StudioLanguage } from "@/lib/studio/agent-config";
import { availableBackgroundSounds, backgroundPreviewUrl, type BackgroundSoundKey } from "@/lib/studio/background-sounds";
import { KEYTERM_LANGUAGES } from "@/lib/studio/compile";
import type { Pronunciation } from "@/lib/studio/pronunciation-rules";
import type { ClonedLibraryVoice, LibraryVoice } from "@/lib/studio/voice-library";
import { VOICE_TIERS, rateLabel, type VoiceTierId } from "@/lib/billing/plans";
import { TELUGU_VOICES, noteClonedVoices, voiceTier } from "@/lib/studio/voices";

type Voice = AgentConfig["voice"];

/** A language's library voices and Repeat Free's cloned voices, which come with every language. */
type VoiceLists = { voices: LibraryVoice[]; cloned: ClonedLibraryVoice[] };

const loaded = new Map<StudioLanguage, Promise<VoiceLists>>();

function fetchVoices(agent: string, language: StudioLanguage): Promise<VoiceLists> {
  let voices = loaded.get(language);
  if (!voices) {
    voices = fetch(`/api/studio/voices?agent=${agent}&language=${language}`).then(async (res) => {
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Could not load the voices.");
      const cloned = (data.cloned ?? []) as ClonedLibraryVoice[];
      // Priced as Natural Pro wherever the Studio shows a price (voiceTier).
      noteClonedVoices(cloned.map((v) => v.id));
      return { voices: data.voices as LibraryVoice[], cloned };
    });
    // A failed load is tried again next time instead of staying failed.
    voices.catch(() => loaded.delete(language));
    loaded.set(language, voices);
  }
  return voices;
}

// If the library can't be reached, Telugu agents can still pick from the voices we know.
const FALLBACK: Partial<Record<StudioLanguage, LibraryVoice[]>> = {
  te: TELUGU_VOICES.map((v) => ({ ...v, tagline: "", gender: "", native: true })),
};

type LibraryState = { language: StudioLanguage; voices: LibraryVoice[] | null; cloned: ClonedLibraryVoice[]; error: string | null };

/**
 * The voices that speak `language`, and Repeat Free's cloned voices, loaded once per page. `voices` is
 * null while loading.
 */
export function useVoiceLibrary(agent: string, language: StudioLanguage): LibraryState {
  const [state, setState] = useState<LibraryState | null>(null);
  useEffect(() => {
    let live = true;
    fetchVoices(agent, language).then(
      ({ voices, cloned }) => live && setState({ language, voices, cloned, error: null }),
      (err: Error) => live && setState({ language, voices: FALLBACK[language] ?? null, cloned: [], error: err.message })
    );
    return () => {
      live = false;
    };
  }, [agent, language]);
  return state?.language === language ? state : { language, voices: null, cloned: [], error: null };
}

function languageName(code: StudioLanguage): string {
  return STUDIO_LANGUAGES.find((l) => l.code === code)?.label ?? code;
}

const GENDER: Record<string, string> = { feminine: "Female", masculine: "Male", gender_neutral: "Neutral" };

// Natural Pro first. Each tier's voices are listed under its name and price a minute.
const TIERS: VoiceTierId[] = ["natural_pro", "natural"];
const perMinute = (tier: VoiceTierId) => `${rateLabel(VOICE_TIERS[tier].ratePaise)} a minute`;

// Gold for Natural Pro and silver for Natural, on the tier's name and its voices' cards.
const TIER_STYLE: Record<VoiceTierId, { badge: string; card: string }> = {
  natural_pro: {
    badge:
      "border-amber-400/70 bg-gradient-to-r from-amber-200 via-yellow-100 to-amber-300 text-amber-900 dark:border-amber-400/40 dark:from-amber-500/30 dark:via-yellow-400/15 dark:to-amber-500/30 dark:text-amber-200",
    card: "border-amber-300 dark:border-amber-400/35",
  },
  natural: {
    badge:
      "border-zinc-400/70 bg-gradient-to-r from-zinc-200 via-white to-zinc-300 text-zinc-700 dark:border-zinc-400/40 dark:from-zinc-500/30 dark:via-zinc-300/15 dark:to-zinc-500/30 dark:text-zinc-100",
    card: "border-zinc-300 dark:border-zinc-500/50",
  },
};
const STAR = "M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.8-4.6 6.6-.9z";

// Only the sounds uploaded to Cartesia; none yet hides the section.
const SOUNDS = availableBackgroundSounds();

/** Line icons for the background sounds, by key, and the section's own. */
const SOUND_ICONS: Record<BackgroundSoundKey, string[]> = {
  office: ["M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z", "M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2", "M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2", "M10 6h4M10 10h4M10 14h4M10 18h4"],
  call_center: ["M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"],
  cafe: ["M10 2v2M14 2v2M6 2v2", "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"],
  quiet_room: ["M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3", "M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z", "M5 18v2M19 18v2"],
  retail: ["M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z", "M3 6h18", "M16 10a4 4 0 0 1-8 0"],
};
const VOLUME_ICON = ["M11 5 6 9H2v6h4l5 4V5z", "M15.5 8.5a5 5 0 0 1 0 7", "M19 5a10 10 0 0 1 0 14"];
const PLAY_ICON = ["M7 4v16l13-8z"];
const STOP_ICON = ["M7 7h10v10H7z"];
const CHECK_ICON = ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "m8.5 12 2.5 2.5 4.5-5"];

function Icon({ paths, className = "h-5 w-5" }: { paths: string[]; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function VoiceTab({
  employeeId,
  config,
  onChange,
  onPronunciations,
}: {
  employeeId: string;
  config: AgentConfig;
  onChange: (voice: Voice) => void;
  // The business's words as the server has them now, or null when they couldn't be read.
  onPronunciations: (words: Pronunciation[] | null) => void;
}) {
  const { voice, languages, script, identity } = config;
  // Only an opening said word for word can be heard here; an instruction is worded anew on each call.
  const opening = spokenWelcome(script);
  const browsable = [languages.main, ...languages.extra];
  const [language, setLanguage] = useState<StudioLanguage>(languages.main);
  const shown = browsable.includes(language) ? language : languages.main;
  const library = useVoiceLibrary(employeeId, shown);
  const [search, setSearch] = useState("");
  const [gender, setGender] = useState("");
  const [accented, setAccented] = useState(false);
  const player = useSamplePlayer();
  const { playing, fetching, play, stop } = player;
  const background = voice.background;
  // The sound the switch turns back on: the one picked last, or the first.
  const [lastSound, setLastSound] = useState<BackgroundSoundKey>(() => (background.sound !== "none" ? background.sound : (SOUNDS[0]?.key ?? "office")));
  const agentName = identity.name.trim() || "your agent";
  // Words, recorded voices, sounds and the opening line show their own failed samples in their sections.
  const problem = problemOf(player, (key) => !/^(say|own|sound|line):/.test(key));
  const soundProblem = problemOf(player, (key) => key.startsWith("sound:"));
  const lineProblem = problemOf(player, (key) => key.startsWith("line:"));
  // Each hello is billed, so one already heard plays again from here until something in it changes.
  const heard = useRef(new Map<string, Blob>());

  const all = library.voices ?? [];
  const query = search.trim().toLowerCase();
  const genders = [...new Set(all.map((v) => v.gender).filter((g) => GENDER[g]))];
  const matches = all.filter((v) => (!query || `${v.name} ${v.tagline}`.toLowerCase().includes(query)) && (!gender || v.gender === gender));
  const native = matches.filter((v) => v.native);
  const others = matches.filter((v) => !v.native);
  const cloned = library.cloned;
  const current = all.find((v) => v.id === voice.voiceId) ?? cloned.find((v) => v.id === voice.voiceId);

  /** A five-second hello from the agent, by name, in the voice and language shown. */
  function listen(id: string) {
    const sample = { agent: employeeId, voiceId: id, language: shown, speed: voice.speed, volume: voice.volume, text: "", name: identity.name };
    const key = JSON.stringify(sample);
    play(id, async () => {
      const kept = heard.current.get(key);
      if (kept) return kept;
      const blob = await voiceSample(sample)();
      heard.current.set(key, blob);
      return blob;
    });
  }

  /** The whole opening line in the chosen voice, as callers hear it first, for judging speed and volume. */
  function listenToOpening() {
    play(
      "line:opening",
      voiceSample({ agent: employeeId, voiceId: voice.voiceId, language: languages.main, speed: voice.speed, volume: voice.volume, text: opening })
    );
  }

  function listenToSound(key: BackgroundSoundKey) {
    play(`sound:${key}`, async () => backgroundPreviewUrl(key));
  }

  function setBackground(next: Partial<Voice["background"]>) {
    onChange({ ...voice, background: { ...background, ...next } });
  }

  function turnSound(on: boolean) {
    if (!on && (playing?.startsWith("sound:") || fetching?.startsWith("sound:"))) stop();
    setBackground({ sound: on ? lastSound : "none" });
  }

  function pickSound(key: BackgroundSoundKey) {
    setLastSound(key);
    setBackground({ sound: key });
  }

  /** The opening line with the chosen sound under it at the chosen volume, as a caller hears the two together. */
  function listenTogether() {
    const sound = background.sound;
    if (sound === "none") return;
    const sample = { agent: employeeId, voiceId: voice.voiceId, language: languages.main, speed: voice.speed, volume: voice.volume, text: opening };
    const key = JSON.stringify(sample);
    const level = background.volume;
    play("sound:together", async () => {
      let line = heard.current.get(key);
      if (!line) {
        line = await voiceSample(sample)();
        heard.current.set(key, line);
      }
      return mixUnder(line, backgroundPreviewUrl(sound), level);
    });
  }

  function soundCard(s: (typeof SOUNDS)[number]) {
    const chosen = background.sound === s.key;
    const key = `sound:${s.key}`;
    return (
      <li
        key={s.key}
        className={`flex items-center gap-3 rounded-xl border p-3 transition has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-accent/25 ${
          chosen ? "border-accent bg-accent-soft/50" : "border-border hover:border-accent/50"
        }`}
      >
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
          <input type="radio" name="background" value={s.key} checked={chosen} onChange={() => pickSound(s.key)} className="sr-only" />
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${chosen ? "bg-accent text-surface" : "bg-accent-soft text-accent"}`}
            aria-hidden
          >
            <Icon paths={SOUND_ICONS[s.key]} />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block text-sm ${chosen ? "font-semibold text-ink" : "font-medium text-foreground"}`}>{s.label}</span>
            <span className="block text-xs text-muted">{s.hint}</span>
          </span>
          {chosen ? <Icon paths={CHECK_ICON} className="h-5 w-5 shrink-0 text-accent" /> : null}
        </label>
        <button
          type="button"
          onClick={() => listenToSound(s.key)}
          aria-label={`${playing === key ? "Stop" : "Listen to"} ${s.label}`}
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-foreground transition hover:border-accent hover:text-accent"
        >
          {fetching === key ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
          ) : (
            <Icon paths={playing === key ? STOP_ICON : PLAY_ICON} className="h-4 w-4" />
          )}
        </button>
      </li>
    );
  }

  function card(v: LibraryVoice | ClonedLibraryVoice) {
    const chosen = voice.voiceId === v.id;
    // A cloned voice says which language it was cloned in when that isn't the one shown.
    const clonedIn = "language" in v && v.language && v.language !== shown ? `Cloned in ${languageName(v.language as StudioLanguage)}` : "";
    return (
      <li key={v.id} className={`flex items-start gap-3 rounded-lg border p-3 ${chosen ? "border-accent bg-background" : TIER_STYLE[voiceTier(v.id)].card}`}>
        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-sm">
          <input type="radio" name="voice" checked={chosen} onChange={() => onChange({ ...voice, voiceId: v.id })} className="mt-1 accent-accent" />
          <span className="min-w-0">
            <span className={`flex items-center gap-2 ${chosen ? "font-semibold text-ink" : "text-foreground"}`}>
              {v.name}
              {v.native ? <span className="rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted">Native</span> : null}
            </span>
            <span className="block truncate text-xs text-muted">{[v.tagline, GENDER[v.gender], clonedIn].filter(Boolean).join(" · ")}</span>
          </span>
        </label>
        <SmallButton onClick={() => listen(v.id)} disabled={fetching !== null && fetching !== v.id} label={`Listen to ${v.name}`}>
          {fetching === v.id ? "Loading…" : playing === v.id ? "Stop" : "Listen"}
        </SmallButton>
      </li>
    );
  }

  /** Voices under their tier's name and price, Natural Pro first; a tier with none in `list` is left out. */
  function byTier(list: LibraryVoice[]) {
    return TIERS.map((tier) => {
      const voices = list.filter((v) => voiceTier(v.id) === tier);
      if (!voices.length) return null;
      return (
        <div key={tier} className="space-y-2">
          <p className="flex items-center gap-2 text-sm">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TIER_STYLE[tier].badge}`}>
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
                <path d={STAR} />
              </svg>
              {VOICE_TIERS[tier].name}
            </span>
            <span className="text-muted">{perMinute(tier)}</span>
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">{voices.map(card)}</ul>
        </div>
      );
    });
  }

  return (
    <div className="space-y-8">
      {cloned.length ? (
        <Section
          title="Repeat Free Cloned Voices"
          hint={`Voices cloned by Repeat Free, ready for your agent. Listen plays the same five-second hello in ${languageName(shown)}.`}
        >
          <div className="space-y-4">{byTier(cloned)}</div>
        </Section>
      ) : null}

      <Section
        title="Voice"
        hint={`Voices that speak ${languageName(shown)}. Listen plays a five-second hello from your agent at the speed and volume set below.`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {browsable.length > 1 ? (
            <select aria-label="Voices for language" value={shown} onChange={(e) => setLanguage(e.target.value as StudioLanguage)} className={`${input} w-auto`}>
              {browsable.map((code) => (
                <option key={code} value={code}>
                  {languageName(code)}
                </option>
              ))}
            </select>
          ) : null}
          {genders.length > 1 ? (
            <select aria-label="Voice gender" value={gender} onChange={(e) => setGender(e.target.value)} className={`${input} w-auto`}>
              <option value="">Any voice</option>
              {genders.map((g) => (
                <option key={g} value={g}>
                  {GENDER[g]}
                </option>
              ))}
            </select>
          ) : null}
          {all.length > 12 ? (
            <input aria-label="Search voices" value={search} placeholder="Search voices" onChange={(e) => setSearch(e.target.value)} className={`${input} min-w-0 flex-1`} />
          ) : null}
        </div>

        {problem ? <p className="text-sm text-red-700 dark:text-red-300">{problem}</p> : null}
        {library.error ? (
          <p className="text-sm text-muted">
            {library.error}
            {library.voices ? " Showing the voices we know instead." : ""}
          </p>
        ) : null}
        {!library.voices && !library.error ? <p className="text-sm text-muted">Loading voices…</p> : null}
        {library.voices && !current ? (
          <p className="text-sm text-muted">
            This agent&apos;s voice isn&apos;t a {languageName(shown)} voice from the library. Pick one below to change it.
          </p>
        ) : null}

        {current ? (
          <p className="text-sm text-muted">
            Calls in {current.name}&apos;s voice cost {perMinute(voiceTier(current.id))} of talk time.
          </p>
        ) : null}

        {native.length ? <div className="space-y-4">{byTier(native)}</div> : null}
        {library.voices && !native.length && !others.length ? <p className="text-sm text-muted">No voices match.</p> : null}

        {others.length ? (
          <div className="space-y-2">
            <SmallButton onClick={() => setAccented(!accented)}>
              {accented ? "Hide" : "Show"} {others.length} voices from other languages that speak {languageName(shown)} with an accent
            </SmallButton>
            {accented ? <div className="space-y-4">{byTier(others)}</div> : null}
          </div>
        ) : null}
      </Section>

      <Section title="How it speaks">
        {opening.trim() ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">Hear your whole opening line in the chosen voice, at these settings.</p>
            <SmallButton onClick={listenToOpening} disabled={fetching !== null && fetching !== "line:opening"}>
              {fetching === "line:opening" ? "Loading…" : playing === "line:opening" ? "Stop" : "Hear your opening line"}
            </SmallButton>
          </div>
        ) : null}
        {lineProblem ? <p className="text-sm text-red-700 dark:text-red-300">{lineProblem}</p> : null}
        <div className="divide-y divide-border">
          <Row label={`Speed: ${voice.speed.toFixed(2)}×`} hint="1 is normal.">
            <input
              type="range"
              min={LIMITS.speed.min}
              max={LIMITS.speed.max}
              step={0.05}
              value={voice.speed}
              onChange={(e) => onChange({ ...voice, speed: Number(e.target.value) })}
              className="w-full accent-accent"
              aria-label="Speed"
            />
          </Row>
          <Row label={`Volume: ${voice.volume.toFixed(2)}×`} hint="1 is normal.">
            <input
              type="range"
              min={LIMITS.volume.min}
              max={LIMITS.volume.max}
              step={0.05}
              value={voice.volume}
              onChange={(e) => onChange({ ...voice, volume: Number(e.target.value) })}
              className="w-full accent-accent"
              aria-label="Volume"
            />
          </Row>
        </div>
      </Section>

      <PronunciationsSection
        employeeId={employeeId}
        voice={voice}
        language={languages.main}
        listensFor={KEYTERM_LANGUAGES.includes(languages.main)}
        player={player}
        onWords={onPronunciations}
      />

      {SOUNDS.length ? (
        <Section
          title="Background sound"
          hint={`A soft sound under the whole call, so calls with ${agentName} sound like they come from a real office, shop or café.`}
          action={<Toggle checked={background.sound !== "none"} onChange={turnSound} label="Background sound" />}
        >
          {background.sound !== "none" ? (
            <div className="space-y-5 border-t border-border pt-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="background-volume" className="flex items-center gap-2 text-sm font-medium text-ink">
                    <Icon paths={VOLUME_ICON} className="h-4 w-4 text-muted" />
                    Volume
                  </label>
                  <span className="text-sm font-semibold tabular-nums text-accent">{Math.round(background.volume * 100)}%</span>
                </div>
                <input
                  id="background-volume"
                  type="range"
                  min={LIMITS.backgroundVolume.min}
                  max={LIMITS.backgroundVolume.max}
                  step={0.05}
                  value={background.volume}
                  onChange={(e) => setBackground({ volume: Number(e.target.value) })}
                  aria-describedby="background-volume-hint"
                  className="w-full accent-accent"
                />
                <p id="background-volume-hint" className="text-xs text-muted">
                  Kept under {agentName}&apos;s voice. Higher makes the room easier to hear.
                </p>
              </div>

              <fieldset className="space-y-2">
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Pick a sound</legend>
                <ul className="grid gap-2 sm:grid-cols-2">{SOUNDS.map(soundCard)}</ul>
              </fieldset>

              {opening.trim() ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-background px-4 py-3">
                  <p className="text-sm text-muted">Hear your opening line with this sound under it, at this volume.</p>
                  <SmallButton onClick={listenTogether} disabled={fetching !== null && fetching !== "sound:together"}>
                    {fetching === "sound:together" ? "Loading…" : playing === "sound:together" ? "Stop" : "Hear them together"}
                  </SmallButton>
                </div>
              ) : null}
              {soundProblem ? <p className="text-sm text-red-700 dark:text-red-300">{soundProblem}</p> : null}
            </div>
          ) : null}
        </Section>
      ) : null}
    </div>
  );
}
