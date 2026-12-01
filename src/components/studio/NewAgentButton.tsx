import Link from "next/link";

/** Opens the creation wizard. */
export function NewAgentButton({ label = "New agent" }: { label?: string }) {
  return (
    <Link
      href="/dashboard/studio/agents/new"
      className="inline-block rounded-full bg-ink px-4 py-2 text-sm font-semibold text-surface transition hover:opacity-90"
    >
      {label}
    </Link>
  );
}
