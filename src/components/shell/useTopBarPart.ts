"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Fired on window when something changed what the top bar shows, such as a payment: every part reloads. */
export const TOP_BAR_REFRESH = "topbar:refresh";

/** Tells the top bar to reload now, instead of on its next interval. */
export function refreshTopBar() {
  window.dispatchEvent(new Event(TOP_BAR_REFRESH));
}

async function fetchPart<T>(part: string, signal: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(`/api/topbar?part=${part}`, { signal, cache: "no-store" });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    // Offline or aborted: the bar keeps what it last showed.
    return null;
  }
}

/**
 * One part of /api/topbar, loaded on mount and whenever `key` changes, and with `everyMs` again
 * on that interval while the tab is in view. `reload` fetches it now. Keeps the last good value
 * through a failed fetch.
 */
export function useTopBarPart<T>(part: string, { everyMs, key }: { everyMs?: number; key?: string } = {}) {
  const [data, setData] = useState<T | null>(null);
  const pending = useRef<AbortController | null>(null);

  // A newer fetch cancels the one before it, so an old answer never lands over a newer one.
  const load = useCallback(() => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    return fetchPart<T>(part, controller.signal).then((value) => {
      if (value !== null && !controller.signal.aborted) setData(value);
    });
  }, [part]);

  useEffect(() => {
    void load();
  }, [load, key]);

  useEffect(() => {
    if (!everyMs) return;
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = window.setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [everyMs, load]);

  useEffect(() => {
    const reload = () => void load();
    window.addEventListener(TOP_BAR_REFRESH, reload);
    return () => window.removeEventListener(TOP_BAR_REFRESH, reload);
  }, [load]);

  useEffect(() => () => pending.current?.abort(), []);

  return { data, reload: load };
}
