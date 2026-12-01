"use client";

import { useEffect, useRef, useState } from "react";

import type { Demo } from "@/landing/content";
import { PauseIcon, PlayIcon } from "@/landing/ui/icons";
import { Waveform } from "@/landing/ui/Waveform";

/** Arrow keys on the track move this far. */
const SEEK_STEP_SECONDS = 5;

function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

/**
 * One recorded call: a play button, a waveform that fills in as it plays, and a track to seek on.
 * Starting one recording stops any other playing on the page.
 */
export function RecordedCall({ demo, seed }: { demo: Demo; seed: number }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTime = () => setCurrent(audio.currentTime);
    const onLoaded = () => setDuration(audio.duration);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      setCurrent(0);
    };
    const onError = () => setFailed(true);

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    // The metadata, or the failure, may have arrived before the page hydrated.
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) onLoaded();
    if (audio.error) onError();

    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
  }, []);

  // Starting one recording stops any other already playing on the page.
  useEffect(() => {
    function onOtherPlay(event: Event) {
      const audio = audioRef.current;
      if (audio && event.target !== audio) audio.pause();
    }
    document.addEventListener("play", onOtherPlay, true);
    return () => document.removeEventListener("play", onOtherPlay, true);
  }, []);

  function seekTo(seconds: number) {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    audio.currentTime = Math.min(Math.max(seconds, 0), audio.duration);
    setCurrent(audio.currentTime);
  }

  function seekToPointer(clientX: number) {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    seekTo(((clientX - rect.left) / rect.width) * duration);
  }

  const available = Boolean(demo.src) && !failed;
  const started = playing || current > 0;
  const progress = duration ? current / duration : 0;
  const length = !demo.src
    ? "Recording soon"
    : failed
      ? "Unavailable"
      : duration
        ? started
          ? `${clock(current)} / ${clock(duration)}`
          : clock(duration)
        : "Audio";

  return (
    <article className="flex flex-col gap-[18px] rounded-[22px] bg-white p-[clamp(16px,4vw,22px)] shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <div className="flex min-w-0 items-center gap-3.5">
        <button
          type="button"
          disabled={!available}
          onClick={() => {
            const audio = audioRef.current;
            if (!audio) return;
            if (audio.paused) void audio.play().catch(() => setFailed(true));
            else audio.pause();
          }}
          aria-label={`${playing ? "Pause" : "Play"} ${demo.title}`}
          className="grid h-[50px] w-[50px] flex-none cursor-pointer place-items-center rounded-full bg-(--lp-brand) text-white shadow-(--lp-brand-shadow) transition-colors hover:bg-(--lp-brand-dark) focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-(--lp-brand) disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
        >
          {playing ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
        </button>
        <div className="min-w-0">
          <div className="text-[13px] tabular-nums text-(--lp-faint)">
            {demo.category} · {length}
          </div>
          <h3 className="mt-0.5 text-lg font-medium tracking-[-0.01em]">{demo.title}</h3>
        </div>
      </div>

      <div className="flex h-10 items-center">
        <Waveform bars={48} height={36} seed={seed} played={!available ? 0 : started ? progress : 1} animate={playing} />
      </div>

      {/* A taller invisible strip around the 4px track, so it's easy to hit. */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={available ? 0 : -1}
        aria-label={`Seek ${demo.title}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(current)}
        aria-valuetext={`${clock(current)} of ${clock(duration)}`}
        aria-disabled={!available}
        onPointerDown={(event) => {
          if (!available) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          seekToPointer(event.clientX);
        }}
        onPointerMove={(event) => {
          if (available && event.currentTarget.hasPointerCapture(event.pointerId)) seekToPointer(event.clientX);
        }}
        onKeyDown={(event) => {
          if (!available) return;
          if (event.key === "ArrowRight" || event.key === "ArrowUp") seekTo(current + SEEK_STEP_SECONDS);
          else if (event.key === "ArrowLeft" || event.key === "ArrowDown") seekTo(current - SEEK_STEP_SECONDS);
          else if (event.key === "Home") seekTo(0);
          else if (event.key === "End") seekTo(duration);
          else return;
          event.preventDefault();
        }}
        className={`-my-2.5 touch-none rounded py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--lp-brand) ${available ? "cursor-pointer" : "cursor-default"}`}
      >
        <div className="relative h-1 overflow-hidden rounded-full bg-(--lp-line)">
          <div className="absolute inset-y-0 left-0 rounded-full bg-(--lp-brand)" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>

      <p className="text-[15px] leading-[1.6] text-(--lp-muted)">{demo.description}</p>

      {demo.src ? <audio ref={audioRef} src={demo.src} preload="metadata" /> : null}
    </article>
  );
}
