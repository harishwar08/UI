"use client";

import { MoreHorizontal, Search } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { AgentAvatar } from "../ui/Avatar";
import { timeAgo } from "../ui/time";

export type RecentAgent = { id: string; name: string; owner: string; updatedAt: string; status: string };

/** A search pill: grey outline, magnifier, as the reference's small table searches. */
export function SearchPill({ value, onChange, placeholder = "Search", className = "w-[11.875rem]" }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <label className={`flex h-8 items-center gap-2 rounded-full border border-rf-line bg-rf-card px-3 transition-colors focus-within:border-rf-line-strong ${className}`}>
      <Search className="size-3.5 text-rf-muted" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 bg-transparent text-[0.7813rem] outline-none placeholder:text-rf-subtle"
      />
    </label>
  );
}

/** "Recents": agents by last edit, searchable, each row opening the agent. */
export function Recents({ agents, title = "Recents" }: { agents: RecentAgent[]; title?: string | null }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...agents].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return q ? sorted.filter((a) => a.name.toLowerCase().includes(q)) : sorted;
  }, [agents, query]);

  return (
    <section aria-label={title ?? "Agents"}>
      {title && <h2 className="text-[0.9375rem] font-medium">{title}</h2>}
      <SearchPill value={query} onChange={setQuery} className="mt-3 w-[11.875rem]" />
      <div className="mt-4">
        <div className="grid grid-cols-[1fr_1fr_2.5rem] px-3 pb-2 text-[0.75rem] text-rf-muted">
          <span>Agent</span>
          <span>Last edited</span>
        </div>
        <div className="border-t border-rf-line">
          <AnimatePresence initial={false}>
            {shown.map((agent) => (
              <motion.div key={agent.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Link
                  href={`/dashboard/agents/${agent.id}`}
                  className="group grid grid-cols-[1fr_1fr_2.5rem] items-center rounded-xl px-3 py-2.5 transition-colors duration-150 hover:bg-rf-tile"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <AgentAvatar seed={agent.id} name={agent.name} />
                    <span className="min-w-0">
                      <span className="block truncate text-[0.8125rem] font-medium">{agent.name}</span>
                      <span className="block truncate text-[0.7188rem] text-rf-muted">{agent.owner}</span>
                    </span>
                  </span>
                  <span className="text-[0.7813rem] text-rf-ink-2">{timeAgo(agent.updatedAt)}</span>
                  <span className="flex justify-end opacity-0 transition-opacity group-hover:opacity-100">
                    <MoreHorizontal className="size-4 text-rf-muted" />
                  </span>
                </Link>
              </motion.div>
            ))}
          </AnimatePresence>
          {shown.length === 0 && <p className="px-3 py-8 text-center text-[0.7813rem] text-rf-muted">{query ? `No agent matches “${query}”.` : "No agents yet."}</p>}
        </div>
      </div>
    </section>
  );
}
