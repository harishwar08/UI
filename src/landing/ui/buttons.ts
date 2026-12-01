/**
 * The theme's three pill buttons as class names, so the same look fits a link or a <button> (the
 * "Get a call" and "Talk to Priya" buttons are buttons that open something on the page).
 */

// min-h keeps every pill at or above the 44px touch target.
const PILL =
  "inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-full text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-(--lp-brand)";

/** Solid brand blue, followed by a › chevron. */
export const BRAND_BUTTON = `${PILL} bg-(--lp-brand) py-3 pl-5 pr-[18px] text-white shadow-(--lp-brand-shadow) hover:bg-(--lp-brand-dark) hover:text-white`;

/** White, for the blue gradients. */
export const LIGHT_BUTTON = `${PILL} bg-white px-[22px] py-[13px] text-(--lp-brand) shadow-[0_6px_20px_rgb(10_40_120/0.2)] hover:text-(--lp-link-hover)`;

/**
 * Outlined, for the blue gradients. Tinted blue rather than the theme's white tint, and deep enough
 * that the white words keep 4.5:1 contrast where the gradients turn pale (0.42 gave about 3:1).
 */
export const GHOST_BUTTON = `${PILL} border border-white/45 bg-[rgb(22_64_214/0.7)] px-[22px] py-[13px] text-white hover:bg-[rgb(22_64_214/0.82)] hover:text-white`;
