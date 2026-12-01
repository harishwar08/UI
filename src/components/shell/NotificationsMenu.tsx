"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";

import { TopBarIcon, TopBarMenu } from "@/components/shell/TopBarMenu";
import { useTopBarPart } from "@/components/shell/useTopBarPart";
import type { TopBarNotice } from "@/lib/data/topbar";

const SEEN_LIMIT = 300;
const POLL_MS = 120_000;

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

const storageKey = (businessId: string) => `rf_seen_notices:${businessId}`;

function readRaw(businessId: string): string {
  try {
    return localStorage.getItem(storageKey(businessId)) ?? "[]";
  } catch {
    return "[]";
  }
}

function parseSeen(raw: string | null): Set<string> | null {
  if (raw === null) return null;
  try {
    const keys: unknown = JSON.parse(raw);
    return new Set(Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}

/** Remembers on this device which notices were opened, newest last, so the badge counts only new ones. */
function markSeen(businessId: string, keys: string[]) {
  const seen = parseSeen(readRaw(businessId)) ?? new Set<string>();
  for (const key of keys) {
    seen.delete(key);
    seen.add(key);
  }
  try {
    localStorage.setItem(storageKey(businessId), JSON.stringify([...seen].slice(-SEEN_LIMIT)));
  } catch {
    // Private mode or storage off: the badge just doesn't remember.
  }
  listeners.forEach((listener) => listener());
}

function ago(at: string, now: number): string {
  const seconds = Math.max(0, (now - Date.parse(at)) / 1000);
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  const days = Math.floor(seconds / 86_400);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

const TONE_DOT: Record<TopBarNotice["tone"], string> = {
  alert: "bg-warn",
  good: "bg-emerald-500",
  info: "bg-accent",
};

/** The bell: what's waiting on the owner and the last week's news, with a count of the ones not yet seen. */
export function NotificationsMenu({ businessId }: { businessId: string }) {
  const { data, reload } = useTopBarPart<{ notices: TopBarNotice[] }>("notices", { everyMs: POLL_MS });
  const raw = useSyncExternalStore(subscribe, () => readRaw(businessId), () => null);
  const seen = useMemo(() => parseSeen(raw), [raw]);
  // What was new when the panel opened, so it stays marked while the panel is up.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [openedAt, setOpenedAt] = useState(0);

  const notices = data?.notices ?? [];
  const unseen = seen ? notices.filter((n) => !seen.has(n.key)) : [];
  const label = unseen.length ? `Notifications, ${unseen.length} new` : "Notifications";

  function onOpen() {
    setFresh(new Set(unseen.map((n) => n.key)));
    setOpenedAt(Date.now());
    markSeen(businessId, notices.map((n) => n.key));
    void reload();
  }

  return (
    <TopBarMenu
      label={label}
      onOpen={onOpen}
      panelClassName="sm:w-96"
      trigger={
        <>
          <TopBarIcon>
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </TopBarIcon>
          {unseen.length ? (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold tabular-nums text-surface ring-2 ring-background">
              {unseen.length > 9 ? "9+" : unseen.length}
            </span>
          ) : null}
        </>
      }
    >
      {(close) => (
        <>
          <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
            <p className="text-sm font-semibold text-ink">Notifications</p>
            <p className="text-xs text-muted">Last 7 days</p>
          </div>
          {notices.length ? (
            <ul className="max-h-[min(70vh,28rem)] divide-y divide-border overflow-y-auto">
              {notices.map((notice) => (
                <li key={notice.key}>
                  <Link href={notice.href} onClick={close} className="flex gap-3 px-4 py-3 transition hover:bg-background">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE_DOT[notice.tone]}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{notice.title}</span>
                        {fresh.has(notice.key) ? (
                          <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">New</span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-sm text-muted">{notice.detail}</span>
                      {notice.at ? <span className="mt-1 block text-xs text-muted">{ago(notice.at, openedAt)}</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-semibold text-ink">{data ? "You're all caught up" : "Loading…"}</p>
              {data ? (
                <p className="mt-1 text-sm text-muted">Visits, interested leads, calls to your number and credit alerts show up here.</p>
              ) : null}
            </div>
          )}
          <Link
            href="/dashboard/settings?section=notifications"
            onClick={close}
            className="block border-t border-border px-4 py-2.5 text-sm font-semibold text-accent transition hover:bg-background"
          >
            Choose where call results and emails go
          </Link>
        </>
      )}
    </TopBarMenu>
  );
}
