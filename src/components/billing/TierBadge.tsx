import { VOICE_TIERS, type VoiceTierId } from "@/lib/billing/plans";

// Gold for Natural Pro and silver for Natural, as on the Studio's Voice tab.
const STYLE: Record<VoiceTierId, string> = {
  natural_pro:
    "border-amber-400/70 bg-gradient-to-r from-amber-200 via-yellow-100 to-amber-300 text-amber-900 dark:border-amber-400/40 dark:from-amber-500/30 dark:via-yellow-400/15 dark:to-amber-500/30 dark:text-amber-200",
  natural:
    "border-zinc-400/70 bg-gradient-to-r from-zinc-200 via-white to-zinc-300 text-zinc-700 dark:border-zinc-400/40 dark:from-zinc-500/30 dark:via-zinc-300/15 dark:to-zinc-500/30 dark:text-zinc-100",
};
const STAR = "M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.8-4.6 6.6-.9z";

/** A voice tier's name on its gold or silver pill. */
export function TierBadge({ tier }: { tier: VoiceTierId }) {
  return (
    <span className={`inline-flex w-fit items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STYLE[tier]}`}>
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
        <path d={STAR} />
      </svg>
      {VOICE_TIERS[tier].name}
    </span>
  );
}
