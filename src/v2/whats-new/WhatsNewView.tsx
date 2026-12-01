"use client";

import { motion } from "motion/react";

import { rise } from "../motion";
import { PageHeader } from "../shell/PageHeader";
import { cn } from "../ui/cn";

type Tag = "New" | "Improved" | "Fixed";
type Entry = { date: string; title: string; body: string; tags: Tag[] };

const TAG_TONE: Record<Tag, string> = {
  New: "bg-rf-brand-soft text-rf-brand",
  Improved: "bg-rf-good-soft text-rf-good",
  Fixed: "bg-rf-pill text-rf-ink-2",
};

/** Newest first. */
const ENTRIES: Entry[] = [
  { date: "2026-11-29", title: "A new dashboard", body: "Agents, deployment and monitoring now live in one panel, with search on Ctrl+K and Ask AI on every page.", tags: ["New"] },
  { date: "2026-11-20", title: "Connect over MCP", body: "Manage voice agents from Cursor, Claude or any MCP-aware client.", tags: ["New"] },
  { date: "2026-10-29", title: "Pay for the voice you use", body: "Talk time is priced by your agent's voice and billed in 10-second blocks. Ringing and unanswered calls stay free.", tags: ["Improved"] },
  { date: "2026-10-12", title: "Buy a phone number from the dashboard", body: "Pick a number and pay its monthly rent from your credits.", tags: ["New"] },
  { date: "2026-09-30", title: "Steadier test calls", body: "Test calls left open in another tab are now charged once, when they end.", tags: ["Fixed"] },
];

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** What's new: a dated changelog, one entry per release, on a thin timeline. */
export function WhatsNewView() {
  return (
    <>
      <PageHeader title="What's new" />
      <div className="mx-auto w-full max-w-[47.5rem] px-5 pb-16 pt-10">
        <ol className="relative border-l border-rf-line">
          {ENTRIES.map((entry, i) => (
            <motion.li key={entry.date} variants={rise} initial="hidden" animate="show" custom={i} className="relative pb-10 pl-6 last:pb-0">
              <span className={cn("absolute -left-[0.3125rem] top-1.5 size-[0.5625rem] rounded-full border-2 border-rf-panel", i === 0 ? "bg-rf-brand" : "bg-rf-line-strong")} />
              <time dateTime={entry.date} className="text-[0.7813rem] text-rf-muted">
                {DATE.format(new Date(`${entry.date}T00:00:00Z`))}
              </time>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <h2 className="text-[1rem] font-medium tracking-[-0.01em] text-rf-ink">{entry.title}</h2>
                {entry.tags.map((tag) => (
                  <span key={tag} className={cn("inline-flex h-5 items-center rounded-full px-2 text-[0.7188rem] font-medium", TAG_TONE[tag])}>
                    {tag}
                  </span>
                ))}
              </div>
              <p className="mt-1 text-[0.8438rem] leading-relaxed text-rf-ink-2">{entry.body}</p>
            </motion.li>
          ))}
        </ol>
      </div>
    </>
  );
}
