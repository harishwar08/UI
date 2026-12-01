import Link from "next/link";

import type { AttentionItem } from "@/lib/studio/attention";

/** The dashboard's short list of things worth the owner's time; nothing at all when there are none. */
export function NeedsAttention({ items }: { items: AttentionItem[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="needs-attention" className="mb-8">
      <h2 id="needs-attention" className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
        Needs your attention
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.key} className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4">
            <div>
              <p className="text-sm font-semibold text-ink">{item.title}</p>
              <p className="mt-1 text-sm text-muted">{item.detail}</p>
            </div>
            <Link href={item.href} className="text-sm font-semibold text-accent hover:underline">
              {item.action} →
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
