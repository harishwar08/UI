"use client";

import { useEffect, useRef, useState } from "react";

// A reason the server gave, shown as it is; anything else gets the general message.
class Refused extends Error {}

const CANT_PLAY = "Could not play this. Check your sound and try again.";

/** A spoken sample from our server: a voice saying `text`, or a short hello from the agent `name` when it's empty. */
export function voiceSample(body: { agent: string; voiceId: string; language: string; speed: number; volume: number; text: string; name?: string }) {
  return async (): Promise<Blob> => {
    const res = await fetch("/api/studio/voices/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Refused(typeof data?.error === "string" ? data.error : "Could not play this voice.");
    }
    return res.blob();
  };
}

/**
 * Plays one sample at a time on the Voice tab. `playing` and `fetching` hold the key the caller
 * gave the sample; pressing the one that's playing or loading stops it. `problem` says which key
 * failed, so each section shows its own.
 */
export function useSamplePlayer() {
  const [playing, setPlaying] = useState<string | null>(null);
  const [fetching, setFetching] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(null);
  const audio = useRef<{ player: HTMLAudioElement; url: string | null } | null>(null);
  // Moved on by every press and by leaving the tab, so a sample that loads after that is dropped.
  const turn = useRef(0);

  function release() {
    const current = audio.current;
    audio.current = null;
    current?.player.pause();
    if (current?.url) URL.revokeObjectURL(current.url);
  }

  useEffect(
    () => () => {
      turn.current++;
      const current = audio.current;
      audio.current = null;
      current?.player.pause();
      if (current?.url) URL.revokeObjectURL(current.url);
    },
    []
  );

  async function play(key: string, load: () => Promise<Blob | string>) {
    const mine = ++turn.current;
    release();
    setProblem(null);
    setPlaying(null);
    if (playing === key || fetching === key) {
      setFetching(null);
      return;
    }
    setFetching(key);
    const failed = (text: string) => {
      setFetching(null);
      setProblem({ key, text });
    };

    let source: Blob | string;
    try {
      source = await load();
    } catch (err) {
      if (mine === turn.current) failed(err instanceof Refused ? err.message : CANT_PLAY);
      return;
    }
    if (mine !== turn.current) return;

    const url = typeof source === "string" ? null : URL.createObjectURL(source);
    const current = { player: new Audio(url ?? (source as string)), url };
    audio.current = current;
    current.player.onended = () => {
      if (audio.current !== current) return;
      release();
      setPlaying(null);
    };
    try {
      await current.player.play();
    } catch {
      if (mine !== turn.current) return;
      release();
      failed(CANT_PLAY);
      return;
    }
    if (mine !== turn.current) return;
    setFetching(null);
    setPlaying(key);
  }

  /** Stops whatever is playing or loading, e.g. when the part of the page it belongs to closes. */
  function stop() {
    turn.current++;
    release();
    setPlaying(null);
    setFetching(null);
  }

  return { playing, fetching, problem, play, stop };
}

export type SamplePlayer = ReturnType<typeof useSamplePlayer>;

/** What went wrong with a sample whose key `mine` owns, for the section that shows that sample. */
export function problemOf(player: SamplePlayer, mine: (key: string) => boolean): string | null {
  return player.problem && mine(player.problem.key) ? player.problem.text : null;
}
