"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

import {
  applyThemeChoice,
  DEVICE_DARK_QUERY,
  readThemeChoice,
  saveThemeChoice,
  savedThemeChoice,
  THEME_STORAGE_KEY,
  type ThemeChoice,
} from "@/lib/theme";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Another tab changed the choice: follow it here too.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    applyThemeChoice(savedThemeChoice());
    onChange();
  };
  // With nothing picked the page follows the device, so the switch follows it too.
  const device = window.matchMedia(DEVICE_DARK_QUERY);
  window.addEventListener("storage", onStorage);
  device.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
    device.removeEventListener("change", onChange);
  };
}

function choose(choice: ThemeChoice) {
  saveThemeChoice(choice);
  listeners.forEach((listener) => listener());
}

/**
 * Puts the saved choice back on <html>. The inline script in the root layout sets it before paint;
 * in development React's Strict Mode remount clears it, and this restores it. A no-op in production.
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    applyThemeChoice(savedThemeChoice());
  }, []);
  return null;
}

const OPTIONS: Array<{ value: ThemeChoice; label: string; icon: React.ReactNode }> = [
  {
    value: "light",
    label: "Light",
    icon: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </>
    ),
  },
  { value: "dark", label: "Dark", icon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /> },
];

/** Light / Dark, marking the mode showing now. `compact` shows icons only, as in the account menu. */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  // The server can't see localStorage or the device, so it renders neither as chosen; React fills it in on hydration.
  const current = useSyncExternalStore<ThemeChoice | null>(subscribe, readThemeChoice, () => null);

  return (
    <div role="radiogroup" aria-label="Colour mode" className="inline-flex rounded-lg border border-border bg-background p-0.5">
      {OPTIONS.map((option) => {
        const selected = current === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={compact ? option.label : undefined}
            title={option.label}
            onClick={() => choose(option.value)}
            className={`flex items-center gap-1.5 rounded-md text-xs font-medium transition ${
              compact ? "p-1.5" : "px-2 py-1"
            } ${selected ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-foreground"}`}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {option.icon}
            </svg>
            {compact ? null : option.label}
          </button>
        );
      })}
    </div>
  );
}
