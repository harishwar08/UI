import Form from "next/form";
import Link from "next/link";

import { USAGE_RANGES, type UsageRange } from "@/lib/data/usage";

const chip = (active: boolean) =>
  `inline-flex items-center rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
    active ? "border-ink bg-ink text-surface" : "border-border bg-surface text-foreground hover:border-accent"
  }`;

const dateField =
  "mt-1 block rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-hidden transition focus:border-accent";

/** The period the Usage page's history shows. It lives in the URL, so a filtered view can be bookmarked or shared. */
export function UsageRangeFilter({ range, today }: { range: UsageRange; today: string }) {
  const custom = range.key === "custom";
  // Custom opens on the dates already showing, so the owner only moves the end they want.
  const customHref = `/dashboard/usage?${new URLSearchParams({ range: "custom", from: range.from, to: range.to })}`;

  return (
    <div>
      <nav aria-label="Show usage for" className="flex flex-wrap gap-2">
        {USAGE_RANGES.map((r) => (
          <Link
            key={r.key}
            href={r.key === "30d" ? "/dashboard/usage" : `/dashboard/usage?range=${r.key}`}
            scroll={false}
            aria-current={range.key === r.key ? "page" : undefined}
            className={chip(range.key === r.key)}
          >
            {r.label}
          </Link>
        ))}
        <Link href={customHref} scroll={false} aria-current={custom ? "page" : undefined} className={chip(custom)}>
          Custom
        </Link>
      </nav>

      {custom ? (
        // Keyed on the dates so the fields show the range the page settled on (swapped or cut to a year).
        <Form key={`${range.from}:${range.to}`} action="/dashboard/usage" scroll={false} className="mt-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="range" value="custom" />
          <label className="block">
            <span className="text-xs font-semibold text-muted">From</span>
            <input type="date" name="from" defaultValue={range.from} max={today} required className={dateField} />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-muted">To</span>
            <input type="date" name="to" defaultValue={range.to} max={today} required className={dateField} />
          </label>
          <button
            type="submit"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent/90"
          >
            Show
          </button>
        </Form>
      ) : null}
    </div>
  );
}
