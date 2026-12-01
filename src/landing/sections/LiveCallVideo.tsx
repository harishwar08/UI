"use client";

import { useEffect, useRef, useState } from "react";

import type { LiveCall } from "@/landing/content";
import { PlayIcon } from "@/landing/ui/icons";

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

/**
 * One filmed call: the poster with a play button, then the video with its own controls once started.
 * Nothing downloads until play. Starting it stops any other recording or video playing on the page, and
 * starting another one stops it.
 */
export function LiveCallVideo({ call }: { call: LiveCall }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    function onOtherPlay(event: Event) {
      const video = videoRef.current;
      if (video && event.target !== video) video.pause();
    }
    document.addEventListener("play", onOtherPlay, true);
    return () => document.removeEventListener("play", onOtherPlay, true);
  }, []);

  function start() {
    setStarted(true);
    // If the browser refuses to play, the controls are there to try again.
    void videoRef.current?.play().catch(() => {});
  }

  return (
    <figure className="flex flex-col">
      <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-(--lp-text)">
        <video
          ref={videoRef}
          src={call.src}
          poster={call.poster}
          preload="none"
          playsInline
          controls={started}
          aria-label={`${call.title}, a call filmed in one take with captions`}
          className="absolute inset-0 h-full w-full object-cover"
        />
        {started ? null : (
          <button
            type="button"
            onClick={start}
            aria-label={`Play ${call.title}, ${clock(call.seconds)}, with sound`}
            className="group absolute inset-0 grid cursor-pointer place-items-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
          >
            <span className="grid h-16 w-16 place-items-center rounded-full bg-(--lp-brand) text-white shadow-(--lp-brand-shadow) transition-transform group-hover:scale-105 motion-reduce:transition-none">
              <PlayIcon className="ml-0.5 h-5 w-5" />
            </span>
          </button>
        )}
      </div>
      <figcaption className="px-1.5 pb-1 pt-3.5">
        <div className="text-[13px] tabular-nums text-(--lp-faint)">
          {call.category} · {clock(call.seconds)}
        </div>
        <h4 className="mt-0.5 text-[17px] font-medium tracking-[-0.01em]">{call.title}</h4>
        <p className="mt-1.5 text-[14px] leading-[1.55] text-(--lp-muted)">{call.description}</p>
      </figcaption>
    </figure>
  );
}
