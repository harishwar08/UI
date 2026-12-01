import { SetupRequestButton } from "@/landing/setup-request/SetupRequestDialog";

/**
 * The strip pinned to the top of the window, offering business owners our done-for-you setup and its
 * special discount; it opens the setup request form. The page's light blues, drifting slowly
 * (lp-bar-drift in globals.css), so it stands apart from the deep blue hero under it, with the page's
 * brand-blue button. One line at every width, so its height stays --lp-bar-height, which the anchor
 * jumps clear.
 */
export function SignupBar() {
  return (
    <SetupRequestButton className="lp-bar-drift group sticky top-0 z-40 flex h-(--lp-bar-height) w-full cursor-pointer items-center justify-center gap-3 bg-(image:--lp-bar-bg) px-(--lp-gutter) text-sm text-(--lp-bar-text) focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-(--lp-focus)">
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="flex-none text-(--lp-brand) max-[380px]:hidden"
      >
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        <path d="M3 13h18" />
      </svg>
      <span className="truncate">
        <strong className="font-semibold">Want this in your business?</strong>
        <span className="max-sm:hidden"> Contact us for setup and a special discount.</span>
      </span>
      <span className="inline-flex flex-none items-center gap-1.5 rounded-full bg-(--lp-cta-bg) px-3 py-1 font-semibold text-(--lp-cta-text) shadow-(--lp-brand-shadow) transition group-hover:-translate-y-px group-hover:bg-(--lp-cta-hover)">
        Contact us <span aria-hidden className="transition-transform group-hover:translate-x-0.5">›</span>
      </span>
    </SetupRequestButton>
  );
}
