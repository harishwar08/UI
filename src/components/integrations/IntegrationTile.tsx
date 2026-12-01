import Link from "next/link";

type Props = {
  mark: React.ReactNode;
  name: string;
  /** What it's for and how it stands, e.g. "WhatsApp · not set up". */
  status: string;
  /** Picked in a chooser. */
  selected?: boolean;
} & ({ href: string; onSelect?: never } | { onSelect: () => void; href?: never });

/** One integration as a card: a link to where it's set up, or a choice in a chooser. */
export function IntegrationTile({ mark, name, status, selected = false, href, onSelect }: Props) {
  const className = `flex w-full flex-col items-start gap-4 rounded-2xl border bg-surface p-5 text-left transition hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
    selected ? "border-accent ring-1 ring-accent" : "border-border"
  }`;
  const body = (
    <>
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-background">{mark}</span>
      <span>
        <span className="block text-base font-semibold text-ink">{name}</span>
        <span className="mt-0.5 block text-sm text-muted">{status}</span>
      </span>
    </>
  );
  return href ? (
    <Link href={href} className={className}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onSelect} aria-pressed={selected} className={className}>
      {body}
    </button>
  );
}

export function AisensyMark() {
  return (
    <svg viewBox="0 0 40 32" className="h-7 w-8" aria-hidden>
      <g stroke="#6b7280" strokeWidth="2.4" strokeLinecap="round">
        <path d="M3 10h11" />
        <path d="M6 16h8" />
        <path d="M3 22h11" />
      </g>
      <circle cx="26" cy="16" r="11" fill="#22c55e" />
      <path d="M28.5 7.5 21 17.5h5l-2.5 7 7.5-10h-5z" fill="#fff" />
    </svg>
  );
}

export function MetaMark() {
  return (
    <svg viewBox="0 0 40 24" className="h-6 w-9" aria-hidden>
      <path
        d="M5 12c0-4.4 2.4-7.5 5.5-7.5 3.5 0 5.6 4 9.5 7.5s6 7.5 9.5 7.5c3.1 0 5.5-3.1 5.5-7.5S32.6 4.5 29.5 4.5c-3.5 0-5.6 4-9.5 7.5s-6 7.5-9.5 7.5C7.4 19.5 5 16.4 5 12z"
        fill="none"
        stroke="#0866ff"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A calendar page in Google's four colours, without Google's own logo. */
export function CalendarMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <rect x="4" y="6" width="24" height="22" rx="3" fill="#fff" stroke="#dadce0" strokeWidth="1.5" />
      <path d="M4 9a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v3H4z" fill="#4285f4" />
      <rect x="9" y="3" width="2.5" height="6" rx="1.25" fill="#1a73e8" />
      <rect x="20.5" y="3" width="2.5" height="6" rx="1.25" fill="#1a73e8" />
      <rect x="8" y="15" width="4" height="4" rx="1" fill="#ea4335" />
      <rect x="14" y="15" width="4" height="4" rx="1" fill="#fbbc04" />
      <rect x="20" y="15" width="4" height="4" rx="1" fill="#34a853" />
      <rect x="8" y="21" width="4" height="4" rx="1" fill="#34a853" />
      <rect x="14" y="21" width="4" height="4" rx="1" fill="#4285f4" />
    </svg>
  );
}
