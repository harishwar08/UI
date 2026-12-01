"use client";

import { ChevronDown, Sparkles } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import { Button } from "../ui/Button";
import { useShell } from "./ShellContext";

export type Crumb = { label: string; href?: string; menu?: boolean };

/** The "Ask AI" pill on every page's top bar; it opens the assistant beside the page. */
export function AskButton() {
  const { assistantOpen, setAssistantOpen } = useShell();
  return (
    <Button variant="secondary" onClick={() => setAssistantOpen(!assistantOpen)} icon={<span className="flex size-4 items-center justify-center rounded-full bg-rf-brand"><Sparkles className="size-2.5 text-white" /></span>}>
      Ask AI
    </Button>
  );
}

/**
 * A page's top bar: its name, or a trail such as "Agent Analytics / v2v ▾ / Agent ▾", on the left;
 * its actions on the right, with Ask AI first unless the page says otherwise.
 */
export function PageHeader({ title, crumbs, actions, ask = true }: { title?: string; crumbs?: Crumb[]; actions?: ReactNode; ask?: boolean }) {
  const trail = crumbs ?? (title ? [{ label: title }] : []);
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-3 bg-rf-panel/90 px-5 backdrop-blur-md">
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-2 text-[0.8438rem]">
        {trail.map((c, i) => (
          <Fragment key={`${c.label}-${i}`}>
            {i > 0 && <span className="text-rf-subtle">/</span>}
            {c.href ? (
              <Link href={c.href} className="truncate text-rf-muted hover:text-rf-ink">
                {c.label}
              </Link>
            ) : (
              <span className={`inline-flex items-center gap-1 truncate ${i === trail.length - 1 ? "text-rf-ink" : "text-rf-muted"}`}>
                {c.label}
                {c.menu && <ChevronDown className="size-3.5 text-rf-muted" />}
              </span>
            )}
          </Fragment>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        {ask && <AskButton />}
        {actions}
      </div>
    </header>
  );
}

/** The page body's width and side padding, as measured on the reference (about 10% each side). */
export function PageBody({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="w-full px-[clamp(1.25rem,7vw,9.375rem)]">
      <div className={`mx-auto w-full max-w-[63rem] pb-16 pt-6 ${className}`}>{children}</div>
    </div>
  );
}
