"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { TopBarIcon } from "@/components/shell/TopBarMenu";
import type { SearchResults } from "@/lib/data/topbar";
import { ownerNav } from "@/lib/navigation";
import { ownerPages } from "@/lib/pages";
import { SETTINGS_SECTIONS } from "@/lib/settings/sections";

type Group = "Do something" | "Pages" | "Agents" | "Campaigns" | "Leads";
type Entry = { id: string; group: Group; label: string; hint?: string; href: string; keywords?: string; download?: boolean };

/** Words people may search for that a page's name doesn't say. */
const KEYWORDS: Record<string, string> = {
  "/dashboard": "dashboard overview results stats",
  "/dashboard/studio/agents": "agents voice script prompt edit facts rules train teach",
  "/dashboard/ai-employee": "knowledge documents pdf upload brochure price list policy",
  "/dashboard/business": "business details website established founded year employees team size about what we do",
  "/dashboard/campaigns": "bulk call list outbound",
  "/dashboard/numbers": "phone number caller id sip trunk vobiz exotel plivo channels calls at once connect buy",
  "/dashboard/integrations": "whatsapp google calendar facebook instagram meta ads lead form webhook",
  "/dashboard/leads": "contacts customers enquiries",
  "/dashboard/calls": "transcripts recordings outcomes pick-up",
  "/dashboard/appointments": "visits bookings site visit",
  "/dashboard/usage": "billing balance payments receipts recharge top up plan",
  "/dashboard/settings": "account profile",
};

const BUSINESS_PAGES = [
  ["products", ownerPages.products.title],
  ["prices", ownerPages.prices.title],
  ["inventory", ownerPages.inventory.title],
  ["offers", ownerPages.offers.title],
  ["faqs", ownerPages.faqs.title],
  ["documents", ownerPages.documents.title],
  ["policies", ownerPages.policies.title],
] as const;

const PAGES: Entry[] = [
  ...ownerNav.flatMap((group) =>
    group.items.map((item): Entry => ({ id: item.href, group: "Pages", label: item.label, href: item.href, keywords: KEYWORDS[item.href] }))
  ),
  ...BUSINESS_PAGES.map(([slug, title]): Entry => ({
    id: `/dashboard/business/${slug}`,
    group: "Pages",
    label: title,
    hint: "Business Information",
    href: `/dashboard/business/${slug}`,
  })),
  { id: "/dashboard/integrations/whatsapp", group: "Pages", label: "WhatsApp", hint: "Integrations", href: "/dashboard/integrations/whatsapp", keywords: "messages chats replies templates" },
  ...SETTINGS_SECTIONS.map((section): Entry => ({
    id: `settings-${section.id}`,
    group: "Pages",
    label: section.label,
    hint: "Settings",
    href: `/dashboard/settings?section=${section.id}`,
    keywords: section.description,
  })),
];

const ACTIONS: Entry[] = [
  { id: "new-agent", group: "Do something", label: "Make a new agent", href: "/dashboard/studio/agents/new", keywords: "create add build agent" },
  { id: "new-campaign", group: "Do something", label: "Start a campaign", href: "/dashboard/campaigns", keywords: "call a list upload contacts csv" },
  { id: "buy", group: "Do something", label: "Buy credits", href: "/dashboard/usage#buy", keywords: "recharge top up pay plan balance" },
  { id: "export", group: "Do something", label: "Download all leads", hint: "CSV", href: "/api/leads/export", keywords: "export csv excel spreadsheet", download: true },
  { id: "ad-link", group: "Do something", label: "Get a tagged ad link", href: "/dashboard/integrations#ad-links", keywords: "utm tracking facebook ads source" },
];

function matches(entry: Entry, words: string[]): boolean {
  const text = `${entry.label} ${entry.hint ?? ""} ${entry.keywords ?? ""}`.toLowerCase();
  return words.every((word) => text.includes(word));
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
}

const SEARCH_ICON = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
);

/**
 * Search across pages, quick actions, and the business's agents, campaigns and leads. Opens from
 * the top bar, Ctrl K (⌘K) or "/"; the bar doesn't show the shortcut. Arrow keys move, Enter opens.
 */
export function SearchPalette() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pressedBackdrop = useRef(false);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // Results for the query they answer, so a slow reply never shows under a newer query.
  const [remote, setRemote] = useState<{ q: string; results: SearchResults } | null>(null);

  function show() {
    const element = dialog.current;
    if (!element || element.open) return;
    setQuery("");
    setActive(0);
    element.showModal();
    input.current?.focus();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else show();
      } else if (event.key === "/" && !event.metaKey && !event.ctrlKey && !isTyping(event.target)) {
        event.preventDefault();
        show();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/topbar?part=search&q=${encodeURIComponent(q)}`, { signal: controller.signal });
        if (response.ok) setRemote({ q, results: (await response.json()) as SearchResults });
      } catch {
        // Aborted by a newer query, or offline: pages and actions still show.
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const results = remote && remote.q === q ? remote.results : null;
  const searching = q.length >= 2 && !results;

  const entries = useMemo((): Entry[] => {
    if (!q) return [...ACTIONS, ...PAGES.slice(0, 8)];
    const words = q.toLowerCase().split(/\s+/);
    const found: Entry[] = [...PAGES.filter((e) => matches(e, words)).slice(0, 6), ...ACTIONS.filter((e) => matches(e, words))];
    if (results) {
      for (const agent of results.agents) {
        found.push({ id: `agent-${agent.id}`, group: "Agents", label: agent.name, hint: "Agent", href: `/dashboard/studio/agents/${agent.id}` });
      }
      for (const campaign of results.campaigns) {
        found.push({ id: `campaign-${campaign.id}`, group: "Campaigns", label: campaign.name, hint: campaign.status, href: `/dashboard/campaigns/${campaign.id}` });
      }
      for (const lead of results.leads) {
        found.push({ id: `lead-${lead.id}`, group: "Leads", label: lead.name, hint: lead.phone, href: `/dashboard/leads?q=${encodeURIComponent(lead.phone)}` });
      }
    }
    if (q.length >= 2) {
      found.push({ id: "all-leads", group: "Leads", label: `Search all leads for “${q}”`, href: `/dashboard/leads?q=${encodeURIComponent(q)}` });
    }
    return found;
  }, [q, results]);

  const current = Math.min(active, entries.length - 1);

  useEffect(() => {
    list.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  function open(entry: Entry | undefined) {
    if (!entry) return;
    dialog.current?.close();
    if (entry.download) window.location.assign(entry.href);
    else router.push(entry.href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + entries.length) % Math.max(entries.length, 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      open(entries[current]);
    }
  }

  const optionId = (index: number) => `${listId}-${index}`;

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center gap-3 rounded-full border border-border bg-surface text-muted shadow-xs transition hover:border-accent/40 hover:text-ink lg:h-11 lg:w-auto lg:min-w-0 lg:max-w-md lg:flex-1 lg:justify-start lg:rounded-2xl lg:px-4"
      >
        <TopBarIcon size={18}>{SEARCH_ICON}</TopBarIcon>
        <span className="hidden min-w-0 flex-1 truncate text-left text-[15px] lg:block">Search agents, leads, pages…</span>
      </button>

      <dialog
        ref={dialog}
        aria-label="Search"
        onPointerDown={(e) => {
          pressedBackdrop.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && pressedBackdrop.current) dialog.current?.close();
        }}
        // Tailwind's reset zeroes the dialog's margin; it sits a little below the top instead of centred.
        className="mx-auto mt-[10vh] w-[calc(100%-1.5rem)] max-w-xl overflow-hidden rounded-2xl border border-border bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/45 dark:backdrop:bg-black/60"
      >
        <div className="flex items-center gap-3 border-b border-border px-4 text-muted">
          <TopBarIcon size={18}>{SEARCH_ICON}</TopBarIcon>
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={entries.length ? optionId(current) : undefined}
            aria-label="Search agents, leads, campaigns and pages"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search agents, leads, campaigns, pages…"
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-hidden placeholder:text-muted"
          />
          <kbd className="hidden shrink-0 rounded-md border border-border bg-background px-1.5 py-0.5 font-sans text-xs sm:block">Esc</kbd>
        </div>

        <ul ref={list} id={listId} role="listbox" aria-label="Results" className="max-h-[min(60vh,28rem)] overflow-y-auto p-2">
          {entries.map((entry, index) => (
            <li key={entry.id} role="presentation">
              {index === 0 || entries[index - 1]!.group !== entry.group ? (
                <p role="presentation" className="px-3 pb-1 pt-3 text-xs font-semibold text-muted first:pt-1">
                  {entry.group}
                </p>
              ) : null}
              <div
                id={optionId(index)}
                role="option"
                aria-selected={index === current}
                data-index={index}
                onPointerMove={() => setActive(index)}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => open(entry)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${index === current ? "bg-accent-soft text-ink" : "text-foreground"}`}
              >
                <span className="min-w-0 flex-1 truncate font-medium">{entry.label}</span>
                {entry.hint ? <span className="shrink-0 truncate text-xs capitalize text-muted">{entry.hint}</span> : null}
              </div>
            </li>
          ))}
          {searching ? <li role="presentation" className="px-3 py-2 text-xs text-muted">Searching your agents, campaigns and leads…</li> : null}
          {!entries.length && !searching ? (
            <li role="presentation" className="px-3 py-8 text-center text-sm text-muted">
              Nothing matches “{q}”.
            </li>
          ) : null}
        </ul>

        <p className="hidden border-t border-border px-4 py-2.5 text-xs text-muted sm:block">
          <kbd className="font-sans font-semibold">↑</kbd> <kbd className="font-sans font-semibold">↓</kbd> to move ·{" "}
          <kbd className="font-sans font-semibold">Enter</kbd> to open · <kbd className="font-sans font-semibold">Esc</kbd> to close
        </p>
      </dialog>
    </>
  );
}
