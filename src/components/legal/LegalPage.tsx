import Link from "next/link";
import type { ReactNode } from "react";

import { COMPANY_NAME, CONTACT, SITE_NAME } from "@/landing/content";

/** The about, privacy policy, terms, pricing, refunds and contact pages: one readable column, each linking to the others. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="min-h-full bg-background">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 md:py-16">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="font-display text-xl font-semibold tracking-tight text-ink">
            {SITE_NAME}
          </Link>
          <nav className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            <Link href="/about" className="hover:text-ink">
              About
            </Link>
            <Link href="/pricing" className="hover:text-ink">
              Pricing
            </Link>
            <Link href="/refunds" className="hover:text-ink">
              Refunds
            </Link>
            <Link href="/privacy" className="hover:text-ink">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-ink">
              Terms
            </Link>
            <Link href="/contact" className="hover:text-ink">
              Contact
            </Link>
          </nav>
        </header>

        <h1 className="mt-12 font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted">Last updated {updated}</p>

        <div className="mt-8 space-y-4 text-[15px] leading-relaxed text-foreground [&_a]:text-accent [&_a]:underline">{children}</div>

        <footer className="mt-16 border-t border-border pt-6 text-sm text-muted">
          © 2026 {COMPANY_NAME} · Hyderabad, India · <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
        </footer>
      </div>
    </main>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 pt-6">
      <h2 className="font-display text-xl font-semibold tracking-tight text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-muted">{children}</ul>;
}
