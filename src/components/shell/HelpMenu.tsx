"use client";

import Link from "next/link";

import { TopBarIcon, TopBarMenu } from "@/components/shell/TopBarMenu";
import { CONTACT } from "@/landing/content";

const ROW = "flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-foreground transition hover:bg-background";

/** Ways to reach the team, and where prices are. */
export function HelpMenu() {
  return (
    <TopBarMenu
      label="Help"
      panelClassName="sm:w-72"
      trigger={
        <TopBarIcon>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" />
        </TopBarIcon>
      }
    >
      {(close) => (
        <div className="p-2">
          <p className="px-3 pb-1 pt-2 text-xs font-semibold text-muted">Talk to us</p>
          <a href={`mailto:${CONTACT}`} onClick={close} className={ROW}>
            <span className="font-medium">Email us</span>
            <span className="min-w-0 truncate text-xs text-muted">{CONTACT}</span>
          </a>
          <div className="my-1 border-t border-border" />
          <Link href="/pricing" onClick={close} className={ROW}>
            <span className="font-medium">Prices and plans</span>
          </Link>
          <p className="px-3 py-2.5 text-xs text-muted">
            Press <kbd className="rounded-sm border border-border bg-background px-1 font-sans">/</kbd> anywhere to search.
          </p>
        </div>
      )}
    </TopBarMenu>
  );
}
