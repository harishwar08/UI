"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Re-reads the page's data every `seconds` while the tab is visible, with a switch to pause it. */
export function AutoRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  const [on, setOn] = useState(true);
  // The last refresh, null until the first one: a time drawn on the server would never match the
  // one the browser draws while hydrating.
  const [at, setAt] = useState<Date | null>(null);

  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      router.refresh();
      setAt(new Date());
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [on, router, seconds]);

  return (
    <div className="flex items-center gap-2 text-xs text-neutral-400">
      <span className={`h-2 w-2 rounded-full ${on ? "animate-pulse bg-emerald-500 motion-reduce:animate-none" : "bg-neutral-600"}`} aria-hidden />
      <span>
        {on ? `Updates every ${seconds}s` : "Paused"}
        {at && ` · last ${at.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", second: "2-digit" })}`}
      </span>
      <button
        type="button"
        onClick={() => {
          if (!on) {
            router.refresh();
            setAt(new Date());
          }
          setOn(!on);
        }}
        className="rounded border border-neutral-700 px-2 py-0.5 text-neutral-300 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500"
      >
        {on ? "Pause" : "Resume"}
      </button>
    </div>
  );
}
