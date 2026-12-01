import Link from "next/link";

/** Shared pieces of the Settings panels. Server-safe: no state. */

export const fieldClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-ink outline-hidden transition focus:border-accent disabled:opacity-70";
export const primaryButton =
  "rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition hover:bg-accent/90 disabled:opacity-50";
export const secondaryButton =
  "rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent disabled:opacity-50";

export function Card({
  title,
  description,
  badge,
  children,
  tone = "default",
}: {
  title: string;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  children?: React.ReactNode;
  tone?: "default" | "danger";
}) {
  return (
    <section
      className={`rounded-2xl border bg-surface p-5 shadow-xs ${tone === "danger" ? "border-danger/40" : "border-border"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className={`text-sm font-semibold ${tone === "danger" ? "text-danger" : "text-ink"}`}>{title}</h3>
          {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
        </div>
        {badge}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

/** A plain label for something not built yet. Never paired with a control. */
export function Soon() {
  return (
    <span className="shrink-0 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-muted">
      Soon
    </span>
  );
}

/** A feature that is coming: its name, what it will do, and the Soon label. */
export function SoonCard({ title, description }: { title: string; description: string }) {
  return <Card title={title} description={description} badge={<Soon />} />;
}

/** A setting that lives on another page. */
export function LinkCard({ title, description, href, label }: { title: string; description: React.ReactNode; href: string; label: string }) {
  return (
    <Card
      title={title}
      description={description}
      badge={
        <Link href={href} className={secondaryButton}>
          {label} →
        </Link>
      }
    />
  );
}

export function Facts({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {items.map((item) => (
        <div key={item.label} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
          <dt className="text-muted">{item.label}</dt>
          <dd className="text-right font-medium text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-muted">{label}</span>
      <span className="mt-1 block">{children}</span>
      {hint ? <span className="mt-1 block text-[11px] text-muted">{hint}</span> : null}
    </label>
  );
}

/** "Saved" or an error under a form, announced to screen readers. */
export function FormStatus({ error, saved }: { error: string; saved: string }) {
  if (error) return <p role="alert" className="text-xs text-danger">{error}</p>;
  if (saved) return <p role="status" className="text-xs text-muted">{saved}</p>;
  return null;
}

export function NotSetUp() {
  return (
    <p className="rounded-xl border border-dashed border-border px-5 py-6 text-sm text-muted">
      Available once your business is set up.
    </p>
  );
}

/** For teammates who can see a setting but not change it. */
export function OwnerOnlyNote() {
  return <p className="text-xs text-muted">Only the business owner can change this.</p>;
}
