"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { SETTINGS_SECTIONS, type SettingsSectionId } from "@/lib/settings/sections";

/** The section list: a column on the left on wide screens, a row of scrolling tabs on a phone. */
export function SettingsNav({ active }: { active: SettingsSectionId }) {
  const nav = useRef<HTMLElement>(null);

  // On a phone the tabs scroll sideways; bring the open one into view, without moving the page.
  useEffect(() => {
    const row = nav.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft += tab.getBoundingClientRect().left - row.getBoundingClientRect().left - 16;
  }, [active]);

  return (
    <nav
      ref={nav}
      aria-label="Settings sections"
      className="-mx-4 overflow-x-auto px-4 pb-1 md:sticky md:top-22 md:mx-0 md:w-56 md:shrink-0 md:overflow-visible md:px-0 md:pb-0"
    >
      <ul className="flex gap-1 md:flex-col">
        {SETTINGS_SECTIONS.map((section) => {
          const current = section.id === active;
          return (
            <li key={section.id} className="shrink-0">
              <Link
                href={`/dashboard/settings?section=${section.id}`}
                aria-current={current ? "page" : undefined}
                className={`block whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
                  current
                    ? "bg-accent-soft font-semibold text-accent"
                    : "text-muted hover:bg-surface hover:text-ink"
                }`}
              >
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
