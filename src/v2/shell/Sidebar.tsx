"use client";

import { ChevronDown, PanelLeft, Search } from "lucide-react";
import { AnimatePresence, motion, type Transition } from "motion/react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { ease, spring } from "../motion";
import { cn } from "../ui/cn";
import { Tooltip } from "../ui/Tooltip";
import { activeHref, NAV, type NavLink } from "./nav";
import { useShell } from "./ShellContext";

// Open: the full panel, its contents set in from the left. Closed: just wide enough to centre the
// row icons. The left inset (--rf-sb-pad) glides with the width.
const OPEN_WIDTH = "15rem";
const OPEN_PAD = "1.25rem";
const CLOSED_PAD = "0.75rem";
const CLOSED_WIDTH = "3.9375rem";
// The panel's width glides; labels fade out fast on close and in a beat later on open.
const SLIDE: Transition = { duration: 0.3, ease: [0.32, 0.72, 0, 1] };
const STILL: Transition = { duration: 0 };

/** Fades a row's words with the panel; they're clipped by the panel edge as it narrows. */
function Fade({ shown, children, className }: { shown: boolean; children: ReactNode; className?: string }) {
  return (
    <motion.span
      aria-hidden={!shown}
      animate={{ opacity: shown ? 1 : 0 }}
      transition={shown ? { duration: 0.2, delay: 0.08, ease: "easeOut" } : { duration: 0.1, ease: "easeIn" }}
      className={cn("whitespace-nowrap", className)}
    >
      {children}
    </motion.span>
  );
}

function Tag({ tag }: { tag: NavLink["tag"] }) {
  if (!tag) return null;
  const tone = tag === "New" ? "bg-rf-brand-soft text-rf-brand" : "bg-rf-pill text-rf-muted";
  return <span className={`rounded-full px-1.5 py-px text-[0.625rem] font-medium leading-4 ${tone}`}>{tag}</span>;
}

/** Lights the clicked row at once, while its page is still on the way. */
function PendingPill() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={cn("absolute inset-0 rounded-full bg-rf-pill transition-opacity duration-150", pending ? "opacity-70" : "opacity-0")} />;
}

/** One row: icon fixed in place, label fading with the panel; the active pill slides between rows. */
function NavRow({ link, active, open }: { link: NavLink; active: boolean; open: boolean }) {
  const Icon = link.icon;
  return (
    <Tooltip label={link.label} disabled={open} className="relative flex w-full">
      <Link
        href={link.href}
        target={link.external ? "_blank" : undefined}
        rel={link.external ? "noopener noreferrer" : undefined}
        aria-current={active ? "page" : undefined}
        aria-label={open ? undefined : link.label}
        className={cn(
          "group relative flex h-[2rem] w-full items-center gap-3 rounded-full px-3 text-[0.8125rem] transition-colors duration-150",
          active ? "font-medium text-rf-ink" : "text-rf-ink-2 hover:bg-rf-tile hover:text-rf-ink",
        )}
      >
        {active && <motion.span layoutId="rf-nav-active" transition={spring.pill} className="absolute inset-0 rounded-full bg-rf-pill" />}
        {!active && <PendingPill />}
        <Icon className="relative size-[0.9375rem] shrink-0" strokeWidth={1.75} />
        <Fade shown={open} className="relative flex min-w-0 items-center gap-2">
          <span className="truncate">{link.label}</span>
          <Tag tag={link.tag} />
        </Fade>
      </Link>
    </Tooltip>
  );
}

function Section({ label, items, collapsible, current, open }: { label: string | null; items: NavLink[]; collapsible?: boolean; current: string | null; open: boolean }) {
  const holdsActive = items.some((i) => i.href === current);
  const [expanded, setExpanded] = useState(true);
  // A closed panel shows every icon; a folded section only hides rows while the panel is open.
  const shown = expanded || holdsActive || !open;
  return (
    <div className="mt-4 first:mt-0">
      {label && (
        <button
          type="button"
          disabled={!collapsible || !open}
          onClick={() => setExpanded((e) => !e)}
          className="group flex h-7 w-full items-center gap-1 px-3 text-left text-[0.75rem] text-rf-muted disabled:cursor-default"
        >
          <Fade shown={open} className="flex items-center gap-1">
            {label}
            {collapsible && (
              <ChevronDown className={cn("size-3 opacity-0 transition-[opacity,transform] duration-150 group-hover:opacity-100", !shown && "-rotate-90 opacity-100")} />
            )}
          </Fade>
        </button>
      )}
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={ease.soft}
            className="flex flex-col gap-px overflow-hidden"
          >
            {items.map((link) => (
              <NavRow key={link.href} link={link} active={link.href === current} open={open} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * The nav panel. Opening and closing glide one panel's width: the icons stay where they are, the
 * words fade and are clipped by the moving edge, and the toggle ends up centred over the icons.
 */
export function Sidebar() {
  const pathname = usePathname();
  const current = activeHref(pathname);
  const { collapsed, toggleCollapsed, openSearch } = useShell();
  const open = !collapsed;
  // The saved state arrives just after the first paint; snap to it, then animate real toggles.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <motion.nav
      aria-label="Main"
      initial={false}
      animate={{ width: open ? OPEN_WIDTH : CLOSED_WIDTH, "--rf-sb-pad": open ? OPEN_PAD : CLOSED_PAD }}
      transition={ready ? SLIDE : STILL}
      className="flex h-full shrink-0 flex-col overflow-hidden border-r border-rf-line bg-rf-panel will-change-[width]"
    >
      <div className="flex h-[3.75rem] items-center justify-between gap-2 pl-[calc(var(--rf-sb-pad)+0.625rem)] pr-[1.09375rem]">
        <Fade shown={open} className="flex min-w-0 flex-1 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={26} height={26} className="size-[1.625rem] shrink-0" />
          <span className="truncate text-[1.0625rem] font-semibold tracking-[-0.02em]">RepeatFree</span>
        </Fade>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={open ? "Close sidebar" : "Open sidebar"}
            aria-expanded={open}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-rf-ink-2 transition-colors hover:bg-rf-pill"
          >
            <PanelLeft className="size-4" strokeWidth={1.75} />
          </button>
      </div>
      <div className="pl-[var(--rf-sb-pad)] pr-3">
        <Tooltip label="Search" disabled={open} className="relative flex w-full">
          <button
            type="button"
            onClick={openSearch}
            aria-label="Search"
            className="flex h-[2rem] w-full items-center gap-3 rounded-full px-3 text-[0.8125rem] text-rf-ink-2 transition-colors hover:bg-rf-tile"
          >
            <Search className="size-[0.9375rem] shrink-0" strokeWidth={1.75} />
            <Fade shown={open} className="flex flex-1 items-center justify-between">
              <span>Search</span>
              <kbd className="font-sans text-[0.7188rem] text-rf-subtle">Ctrl+K</kbd>
            </Fade>
          </button>
        </Tooltip>
      </div>
      <div className="mt-3 flex-1 overflow-y-auto overflow-x-hidden pb-4 pl-[var(--rf-sb-pad)] pr-3 [scrollbar-width:none]">
        {NAV.map((s) => (
          <Section key={s.label ?? "top"} label={s.label} items={s.items} collapsible={s.collapsible} current={current} open={open} />
        ))}
      </div>
    </motion.nav>
  );
}
