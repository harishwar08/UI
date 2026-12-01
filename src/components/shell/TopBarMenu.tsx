"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** The round icon button the top bar uses for its menus. */
export const ICON_BUTTON =
  "relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-foreground shadow-xs transition hover:border-accent/40 hover:text-ink aria-expanded:border-accent/50 aria-expanded:text-ink lg:h-11 lg:w-11";

export function TopBarIcon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

type TopBarMenuProps = {
  /** The trigger's accessible name. */
  label: string;
  trigger: ReactNode;
  triggerClassName?: string;
  /** Width and padding of the panel on screens wider than a phone. */
  panelClassName?: string;
  /** Extra classes for the wrapper around the button and panel. */
  className?: string;
  onOpen?: () => void;
  children: (close: () => void) => ReactNode;
};

/**
 * A button that opens a panel under it. Closes on Escape (back to the button), a click outside
 * or moving to another page. On a phone the panel spans the screen instead of hanging off the button.
 */
export function TopBarMenu({
  label,
  trigger,
  triggerClassName = ICON_BUTTON,
  panelClassName = "sm:w-80",
  className = "",
  onOpen,
  children,
}: TopBarMenuProps) {
  const pathname = usePathname();
  // The page it was opened on: moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpenOn(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpenOn(null);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (!open) onOpen?.();
    setOpenOn(open ? null : pathname);
  }

  return (
    <div ref={root} className={`sm:relative ${className}`}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={panelId}
          className={`absolute inset-x-3 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-border bg-surface shadow-lg sm:inset-x-auto sm:right-0 ${panelClassName}`}
        >
          {children(() => setOpenOn(null))}
        </div>
      ) : null}
    </div>
  );
}
